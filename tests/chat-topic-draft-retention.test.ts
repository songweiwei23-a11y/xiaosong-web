import { afterEach, describe, expect, it, vi } from 'vitest';
import { readCode } from './helpers/source';
import { readDifyStream } from '@/lib/sse-stream';

vi.mock('@/lib/api-guard', () => ({
  requireUser: async () => ({ ok: true, userId: 'u1' }),
  requireUserWithQuota: async () => ({ ok: true, userId: 'u1' }),
  incrementUsageServer: async () => {},
}));
vi.mock('@/lib/dify-conversation', () => ({
  getDifyConversationId: async () => null,
  saveDifyConversationId: async () => {},
  clearDifyConversationId: async () => {},
  isInvalidConversationError: () => false,
}));
vi.mock('@/lib/creation-quota', () => ({
  reserveCreation: async () => ({ ok: true, reservation: { userId: 'u1', feature: 'freeChat', requestId: 'request-1' } }),
  releaseCreation: async () => {}, recordCreationCompletion: async () => {},
}));
vi.mock('@/lib/generation-task', () => ({ ensureGenerationTask: async () => null, updateGenerationTask: async () => false, saveGenerationVersion: async () => null, refreshGenerationHeartbeat: async () => {} }));
vi.mock('@/lib/topic-library-server', () => ({ loadPriorTopicSections: async () => [], saveFollowUpTopics: async () => true }));
vi.mock('@/lib/admin-auth', () => ({ getServiceSupabase: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) }) }));
vi.mock('@/lib/learning-signals', () => ({ recordGenerationSignal: async () => {} }));
vi.mock('@/lib/free-chat', () => ({ queueGenerationReview: async () => {} }));
vi.mock('@/lib/chat-quota', () => ({ prepareWebSearch: async () => ({ observe: async () => {}, finish: async () => {}, quota: null }) }));

const encoder = new TextEncoder();
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});
const sse = (event: object) => `data: ${JSON.stringify(event)}\n\n`;

async function eventsFrom(response: Response) {
  return (await response.text()).split('\n\n').filter(x => x.startsWith('data: ')).map(x => JSON.parse(x.slice(6)));
}

describe('自由对话新选题错误保留草稿', () => {
  it('上游给出部分正文后报错，页面不会被 message_replace 空内容清除', async () => {
    vi.stubEnv('DIFY_API_KEY', 'test-key');
    vi.stubEnv('DIFY_BASE_URL', 'https://dify.test/v1');
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(sse({ event: 'message', answer: '已有可用的半批选题', conversation_id: 'c1' })));
        controller.enqueue(encoder.encode(sse({ event: 'error', message: 'rate limit exceeded' })));
        controller.close();
      },
    });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(stream, { status: 200 })));
    const { POST } = await import('@/app/api/dify/chat/route');
    const response = await POST(new Request('https://local/api/dify/chat', {
      method: 'POST',
      body: JSON.stringify({ taskType: '选题策划', freeChat: true, query: '再来三条新选题', question: '再来三条新选题' }),
    }) as any);
    const output = await response.text();
    const events = output.split('\n\n').filter(x => x.startsWith('data: ')).map(x => JSON.parse(x.slice(6)));
    const page: string[] = [];
    await expect(readDifyStream(new Response(output), {
      onChunk: (_piece, full) => page.push(full),
      onPartialSaved: (message) => page.push(message),
    })).rejects.toThrow();
    expect(page.some(text => text.includes('已有可用的半批选题'))).toBe(true);
    expect(events.some(e => e.event === 'message_replace' && e.answer === '')).toBe(false);
    expect(events.some(e => e.event === 'partial_saved')).toBe(true);
    expect(events.some(e => e.event === 'error')).toBe(true);
  });

  it('模型明确报错前已有部分正文时保留正文并标记草稿', () => {
    const source = readCode('app/api/dify/chat/route.ts');
    expect(source).toMatch(/if \(askingNewTopics && answerText\.trim\(\)\) \{\s*await checkpointDraft\(true\);\s*await checkpointPromise;\s*sendEvent\(\{ event: 'partial_saved'/);
    expect(source).not.toMatch(/message_replace', answer: '', topic_draft: true/);
  });

  it('读取异常时也强制保存 40 字以上的可恢复正文', () => {
    const source = readCode('app/api/dify/chat/route.ts');
    expect(source).toMatch(/if \(!generationCompleted && generationTask && answerText\.trim\(\)\) \{\s*await checkpointDraft\(true\);\s*await checkpointPromise;/);
  });

});
