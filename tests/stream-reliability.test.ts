// 地基门槛（2026-10-23）有专门的测试（tests/foundation-gate*.test.ts）。这里只测本文件的功能，地基一律放行。
vi.mock('@/lib/foundation-gate', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/foundation-gate')>()),
  foundationGate: async () => null,
}));
vi.mock('@/lib/creation-quota', () => ({ reserveCreation: vi.fn(async () => ({ ok: true, reservation: { userId: 'test-user', feature: 'script', requestId: 'test-request-id-12345' } })), releaseCreation: vi.fn(async () => {}), recordCreationCompletion: vi.fn(async () => {}), completionUsage: vi.fn(() => ({})), creationRequestFingerprint: (body: unknown) => JSON.stringify(body) }));
vi.mock('@/lib/generation-task', async (original) => ({
  ...(await original<typeof import('@/lib/generation-task')>()),
  ensureGenerationTask: vi.fn(async () => null),
  updateGenerationTask: vi.fn(async () => false),
  saveGenerationVersion: vi.fn(async () => null),
}));
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * 生成不中断、不"点了没反应"。
 *
 * 【线上实测 9/24】
 * - 内容定位 13:14、13:15、13:19 连续三次，Dify 记录全是
 *   "Input exceeds the model's context window"：所有板块共用一个会话，
 *   里面攒了 60 条、单条两三万字的问答。Dify 在流里报错，我们的接口把报错事件丢了，
 *   页面收到空内容、一句提示都没有。
 * - 账号定位 12:05、12:22 两次，Dify 那边都完整写完（1.4 万、1.2 万字），
 *   我们这边一条都没存上：五分钟的长流半路断了。
 *
 * 这里不扫源码，真的把接口跑起来，用假的 Dify 流喂它，看页面最终拿到什么。
 */

vi.mock('@/lib/api-guard', () => ({
  requireUser: vi.fn(async () => ({ ok: true, userId: 'u1' })),
  requireUserWithQuota: vi.fn(async () => ({ ok: true, userId: 'u1' })),
  incrementUsageServer: vi.fn(async () => {}),
}));
vi.mock('@/lib/dify-conversation', () => ({
  getDifyConversationId: vi.fn(async () => 'shared-conv'),
  saveDifyConversationId: vi.fn(async () => {}),
  clearDifyConversationId: vi.fn(async () => {}),
  isInvalidConversationError: vi.fn(() => false),
}));
vi.mock('@/lib/topic-library-server', () => ({
  loadPriorTopicSections: vi.fn(async () => []),
  loadLatestTopicCompletion: vi.fn(async () => null),
}));
vi.mock('@/lib/dify-recover', () => ({
  waitForDifyMessage: vi.fn(),
  fetchDifyMessage: vi.fn(async () => ({ status: 'done', answer: '全文' })),
}));

import { POST } from '@/app/api/dify/stream/route';
import { reserveCreation, releaseCreation, recordCreationCompletion } from '@/lib/creation-quota';
import { incrementUsageServer } from '@/lib/api-guard';
import { clearDifyConversationId, getDifyConversationId, saveDifyConversationId } from '@/lib/dify-conversation';
import { waitForDifyMessage } from '@/lib/dify-recover';
import { loadLatestTopicCompletion, loadPriorTopicSections } from '@/lib/topic-library-server';
import { readDifyStream, recoverDifyAnswer, DifyStreamError } from '@/lib/sse-stream';
import { isContextOverflowError, difyEventError, friendlyDifyError } from '@/lib/dify-errors';
import { readCode } from './helpers/source';
import { ensureGenerationTask, saveGenerationVersion } from '@/lib/generation-task';

/** 线上那条报错的原文开头 */
const OVERFLOW = `Run failed: req_id: 4c543e8c61 PluginInvokeError: {"args":{"description":"[models] Error: API request failed with status code 400: {\\"error\\":{\\"message\\":\\"Input exceeds the model's context window. Please reduce`;

const ev = (o: object) => `data: ${JSON.stringify(o)}\n\n`;
const msg = (answer: string) => ev({ event: 'message', answer, conversation_id: 'c1', message_id: 'm1' });

/** 假的 Dify 流：按给定片段逐块吐出；breakAfter 为 true 时最后网络断掉 */
function difyStream(parts: string[], { breakAfter = false } = {}) {
  const enc = new TextEncoder();
  const queue = [...parts];
  // 读一次给一块，给完了再断——在 start 里直接 error 会把没读走的块一起丢掉
  return new Response(
    new ReadableStream({
      pull(c) {
        const p = queue.shift();
        if (p !== undefined) c.enqueue(enc.encode(p));
        else if (breakAfter) c.error(new TypeError('terminated'));
        else c.close();
      },
    }),
    { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
  );
}

let difyCalls: any[] = [];
function mockDify(...responses: Response[]) {
  difyCalls = [];
  const queue = [...responses];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      // 现实审阅（2026-10-28，lib/reality-repair）是生成稿之后多出的一次调用：回「无」，不占这里的回复，也不算在这里的次数里
      if (String(body?.query ?? '').includes('找一种毛病')) return difyStream([msg('无'), ev({ event: 'message_end', conversation_id: 'c1', message_id: 'm1' })]);
      difyCalls.push({ url, body });
      return queue.shift()!;
    })
  );
}

const call = (taskType: string, headers?: HeadersInit) =>
  POST(
    new Request('http://x/api/dify/stream', {
      method: 'POST',
      headers,
      body: JSON.stringify({ taskType, query: '写点东西', profileId: 'p1' }),
    }) as any
  );

beforeEach(() => vi.clearAllMocks());
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('流式接口：报错要说出来，不能一声不吭', () => {
  it('方向按用户选的派别交付，偏离配比时在同一会话重写并核对修正版', async () => {
    vi.spyOn(await import('@/lib/admin-auth'), 'getServiceSupabase').mockReturnValueOnce(null as never);
    const wrong = '### 方向1：店招怎么认\n- **内容类型**：36计·第35计 街头采访\n- **内容方向**：找人说说看招牌的经验。';
    const right = '### 方向1：找店要走几步\n- **内容类型**：四大脚本·晒过程·过程展示\n- **爆款元素**：成本｜实走从街口到门口的一段路\n- **内容方向**：跟随第一次到店的步行路线。';
    const stream = (answer: string) => difyStream([msg(answer), ev({ event: 'message_end', conversation_id: 'c1', message_id: 'm1' })]);
    mockDify(stream(wrong), stream('{"unsupported":[]}'), stream(right));
    const res = await POST(new Request('http://x/api/dify/stream', { method: 'POST', body: JSON.stringify({
      taskType: '创作方向', profileId: 'p1', query: '出一个方向', historyInput: { count: 1, scriptsShare: 100, routeManual: false },
    }) }) as any);
    expect(await readDifyStream(res)).toContain('跟随第一次到店的步行路线');
    expect(difyCalls.some(call => call.body.query.includes('完整修正版') && call.body.conversation_id === 'c1')).toBe(true);
    expect(recordCreationCompletion).toHaveBeenCalled();
  });
  it('恢复协议先发任务，模型完成后再发草稿保存状态', async () => {
    vi.mocked(ensureGenerationTask).mockResolvedValueOnce({
      id: 'saved-task', existing: false, status: 'accepted', stage: 'accepted',
    });
    vi.mocked(saveGenerationVersion).mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    let resume!: (response: Response) => void;
    const upstream = new Promise<Response>(resolve => { resume = resolve; });
    vi.stubGlobal('fetch', vi.fn(async () => upstream));
    const started = performance.now();
    const response = await call('成交理由', { 'x-generation-resume': '1' });
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    expect(decoder.decode((await reader.read()).value)).toContain('"event":"task_accepted"');
    expect(performance.now() - started).toBeLessThan(3_000);
    const done = performance.now();
    resume(difyStream([msg('本轮真实材料'), ev({ event: 'message_end', conversation_id: 'c1', message_id: 'm1' })]));
    let output = '';
    while (!output.includes('"event":"draft_saved"')) {
      const next = await reader.read();
      if (next.done) break;
      output += decoder.decode(next.value);
    }
    expect(output).toContain('"event":"draft_saved"');
    expect(performance.now() - done).toBeLessThan(2_000);
    while (!(await reader.read()).done) { /* finish the simulated request */ }
  });

  it('预占失败时没有付费模型请求', async () => {
    vi.mocked(reserveCreation).mockResolvedValueOnce({ ok: false, response: Response.json({ error: 'busy' }, { status: 503 }) });
    mockDify();
    expect((await call('脚本生成')).status).toBe(503);
    expect(difyCalls).toHaveLength(0);
    expect(incrementUsageServer).not.toHaveBeenCalled();
  });

  it('上游 HTTP 拒绝请求时释放预占', async () => {
    mockDify(new Response('rejected', { status: 429 }));
    expect((await call('脚本生成')).status).toBe(429);
    expect(releaseCreation).toHaveBeenCalledTimes(1);
    expect(incrementUsageServer).not.toHaveBeenCalled();
  });
  it('会话塞满了：换新会话重来一次，用户照样拿到结果', async () => {
    mockDify(
      difyStream([ev({ event: 'error', message: OVERFLOW, conversation_id: 'shared-conv' })]),
      difyStream([msg('新会话'), msg('写出来了'), ev({ event: 'message_end', conversation_id: 'c1', message_id: 'm1' })])
    );
    const res = await call('成交理由');
    expect(await readDifyStream(res)).toBe('新会话写出来了');

    expect(difyCalls).toHaveLength(2);
    expect(difyCalls[0].body.conversation_id).toBe('shared-conv');
    expect(difyCalls[1].body.conversation_id).toBeUndefined();
    // 旧的共用会话清掉，别的板块下次也不会接着撞
    expect(clearDifyConversationId).toHaveBeenCalledWith('u1', 'p1', 'shared-conv');
    expect(incrementUsageServer).toHaveBeenCalledTimes(1);
  });

  it('报错不是会话太长：不重试，把能看懂的话告诉用户', async () => {
    mockDify(difyStream([ev({ event: 'error', message: 'rate limit exceeded (429)' })]));
    const res = await call('脚本生成');
    await expect(readDifyStream(res)).rejects.toThrow('AI 这会儿太忙了');
    expect(difyCalls).toHaveLength(1);
    expect(incrementUsageServer).not.toHaveBeenCalled();
    expect(releaseCreation).toHaveBeenCalledTimes(1);
  });

  it('工作流节点失败也算报错', async () => {
    mockDify(difyStream([ev({ event: 'workflow_finished', data: { status: 'failed', error: 'node timeout' } })]));
    await expect(readDifyStream(await call('脚本生成'))).rejects.toThrow('超时');
  });

  it('正常结束却一个字没有：明说，不再"点了没反应"', async () => {
    mockDify(difyStream([ev({ event: 'workflow_started' })]));
    await expect(readDifyStream(await call('脚本生成'))).rejects.toThrow('没有生成出内容');
  });

  it('三份定位不接共用会话，也不写回去（它们会把共用会话撑爆）', async () => {
    for (const t of ['账号定位', '商业定位', '内容定位']) {
      mockDify(difyStream([msg('定位'), ev({ event: 'message_end', conversation_id: 'c1', message_id: 'm1' })]));
      expect(await readDifyStream(await call(t))).toBe('定位');
      expect(difyCalls[0].body.conversation_id).toBeUndefined();
    }
    expect(saveDifyConversationId).not.toHaveBeenCalled();
  });

  it('没有完整稿件的成交理由仍可接共用会话、写完记下来', async () => {
    mockDify(difyStream([msg('脚本'), ev({ event: 'message_end', conversation_id: 'c1', message_id: 'm1' })]));
    expect(await readDifyStream(await call('成交理由'))).toBe('脚本');
    expect(difyCalls[0].body.conversation_id).toBe('shared-conv');
    expect(saveDifyConversationId).toHaveBeenCalledWith('u1', 'c1', 'p1', '成交理由');
  });

  it('选题和脚本顺着同一档案会话生成，选中素材仍以当前输入为准', async () => {
    vi.mocked(getDifyConversationId).mockResolvedValueOnce(null).mockResolvedValueOnce('c1');
    const done = ev({ event: 'message_end', conversation_id: 'c1', message_id: 'm1' });
    mockDify(difyStream([msg('第一批选题'), done]), difyStream([msg('接着写脚本'), done]));
    expect(await readDifyStream(await call('选题策划'))).toBe('第一批选题');
    expect(saveDifyConversationId).toHaveBeenCalledWith('u1', 'c1', 'p1', '选题策划', 'creation', 'topic');

    const response = await POST(new Request('http://x/api/dify/stream', {
      method: 'POST',
      body: JSON.stringify({ taskType: '脚本生成', query: '写选中的这一条', profileId: 'p1', creationSettings: { focusContent: '已选主题' } }),
    }) as any);
    expect(await readDifyStream(response)).toBe('接着写脚本');
    expect(difyCalls[0].body.conversation_id).toBeUndefined();
    expect(difyCalls[1].body.conversation_id).toBe('c1');
    expect(difyCalls[1].body.query).toContain('已选主题');
    expect(difyCalls[1].body.query).toContain('不要只换标题、词语或顺序');
    expect(getDifyConversationId).toHaveBeenCalledWith('u1', 'p1', 'creation', 'script');
  });

  it('方向选题续接原会话，流式草稿原样交付并保留地基约束', async () => {
    vi.stubEnv('ASSISTANT_API_KEY', '');
    vi.mocked(getDifyConversationId).mockResolvedValueOnce('old-direction-window');
    const raw = '## 选题1：翻旧招牌背面的街名\n**爆款元素**：怀旧｜翻转旧招牌逐字拍清街名\n\n## 选题2：预约本怎么记\n**爆款元素**：人群｜手部跟拍店主填写一笔预约\n\n## 选题3：旧照片里留下什么\n**爆款元素**：奇葩｜放大开店照片逐处看门口细节';
    mockDify(difyStream([msg(raw), ev({ event: 'message_end', conversation_id: 'old-direction-window', message_id: 'm1' })]));
    const response = await POST(new Request('http://x/api/dify/stream', {
      method: 'POST',
      body: JSON.stringify({
        taskType: '选题策划', profileId: 'p1', query: '旧版页面未传来源标签的方向选题',
        inputs: {
          topicCount: 3, tactic: '南北/地域差异',
          sourceReference: '方向资料：南乐旧招牌和郑州现店的搬店经历。',
          personalRequirement: '只有旧招牌、预约本和开店照片可拍；用户没有要求两地实测或直接对照。',
        },
      }),
    }) as any);
    const onChunk = vi.fn();
    await expect(readDifyStream(response, { onChunk })).resolves.toContain('翻旧招牌背面的街名');
    expect(onChunk).toHaveBeenCalledWith(expect.any(String), expect.stringContaining('翻旧招牌背面的街名'));
    expect(difyCalls[0].body.conversation_id).toBe('old-direction-window');
    expect(difyCalls[0].body.query).toContain('未授权，禁止任何两地老板分别做事');
    expect(difyCalls[0].body.query).toContain('不同主元素要对应不同看点、证据与镜头动作');
    // 质量状态不会拦截或改写用户已经看到的正文，仍按成功生成结算。
    expect(recordCreationCompletion).toHaveBeenCalled();
    expect(incrementUsageServer).toHaveBeenCalledTimes(1);
  });

  it('选题先流出草稿，历史撞题仅标注质量状态，不删除用户正文', async () => {
    vi.stubEnv('ASSISTANT_API_KEY', '');
    vi.mocked(loadPriorTopicSections).mockResolvedValueOnce([]).mockResolvedValueOnce([{ title: '柜门开合测试', body: '展示铰链开合' }]);
    const raw = '## 选题1：柜门开合测试\n展示铰链开合\n\n## 选题2：抽屉满载对比\n对比不同承重时的抽拉动作';
    mockDify(difyStream([msg(raw), ev({ event: 'message_end' })]));
    const response = await POST(new Request('http://x/api/dify/stream', {
      method: 'POST',
      body: JSON.stringify({ taskType: '选题策划', query: '出一条选题', profileId: 'p1', inputs: { topicCount: 1 } }),
    }) as any);
    const onChunk = vi.fn();
    const onTopicBatch = vi.fn();
    const result = await readDifyStream(response, { onChunk, onTopicBatch });
    expect(onChunk.mock.calls[0][1]).toContain('柜门开合测试');
    expect(onTopicBatch).toHaveBeenCalledWith(expect.objectContaining({ count: 2, requested: 1, removed: 0 }));
    expect(result).toContain('抽屉满载对比');
    expect(result).toContain('柜门开合测试');
    expect(recordCreationCompletion).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ result: expect.stringContaining('柜门开合测试') }), '选题策划');
    expect(incrementUsageServer).toHaveBeenCalledTimes(1);
  });

  it('上游仍在写时就能收到选题正文，断线的未核对草稿不算成稿', async () => {
    let upstream!: ReadableStreamDefaultController<Uint8Array>;
    const encoder = new TextEncoder();
    mockDify(new Response(new ReadableStream({ start(controller) { upstream = controller; } })));
    const res = await call('选题策划');
    const reader = res.body!.getReader();
    try {
      upstream.enqueue(encoder.encode(msg('## 选题1：第一段')));
      const chunk = await reader.read();
      expect(new TextDecoder().decode(chunk.value)).toContain('第一段');
      expect(incrementUsageServer).not.toHaveBeenCalled();
    } finally {
      upstream.enqueue(encoder.encode(ev({ event: 'message_end', conversation_id: 'c1' })));
      upstream.close();
      while (!(await reader.read()).done) { /* drain */ }
    }
    const partial = difyStream([ev({ answer: '未核对草稿', topic_draft: true })]);
    await expect(readDifyStream(partial)).rejects.toThrow('选题尚未完成核对');
  });

  it('相同设置同时提交时等首轮存好，第二轮在同一 Dify 对话里续写', async () => {
    vi.stubEnv('ASSISTANT_API_KEY', '');
    const body = { taskType: '选题策划', query: '首次用的完整创作表单', profileId: 'p1', inputs: { topicCount: 1 } };
    const first = '## 选题1：柜门开合测试\n拍铰链调节前后的门缝';
    const second = '## 选题1：抽屉满载对比\n对比不同承重时的抽拉动作';
    const done = ev({ event: 'message_end', conversation_id: 'c1' });
    mockDify(difyStream([msg(first), done]), difyStream([msg(second), done]));

    let saved: string | null = null;
    let unlock!: () => void;
    const store = new Promise<void>((resolve) => { unlock = resolve; });
    vi.mocked(getDifyConversationId).mockResolvedValueOnce(null).mockImplementationOnce(async () => saved);
    vi.mocked(saveDifyConversationId).mockImplementationOnce(async (_user, id) => { await store; saved = id; });
    vi.mocked(loadLatestTopicCompletion).mockResolvedValueOnce({
      fingerprint: JSON.stringify(body),
      topics: [{ title: '柜门开合测试', body: '拍铰链调节前后的门缝' }],
    });
    const generate = () => POST(new Request('http://x/api/dify/stream', {
      method: 'POST', body: JSON.stringify(body),
    }) as any);
    const firstResponse = readDifyStream(await generate());
    const secondResponse = generate();
    try {
      await vi.waitFor(() => expect(saveDifyConversationId).toHaveBeenCalled());
      expect(difyCalls).toHaveLength(1);
    } finally {
      unlock();
    }
    expect(await firstResponse).toContain('柜门开合测试');
    expect(await readDifyStream(await secondResponse)).toContain('抽屉满载对比');
    expect(difyCalls[1].body.conversation_id).toBe('c1');
    expect(difyCalls[1].body.query).toContain('再出 1 条新选题');
    expect(difyCalls[1].body.query).toContain('柜门开合测试');
    expect(difyCalls[1].body.query).not.toContain('首次用的完整创作表单');
    expect(difyCalls[1].body.inputs.query).toBe(difyCalls[1].body.query);
  });

  it('服务端不因历史撞题静默重写或额外调用模型，页面负责补齐不足条数', async () => {
    vi.stubEnv('ASSISTANT_API_KEY', '');
    vi.mocked(getDifyConversationId).mockResolvedValueOnce(null);
    const repeated = { title: '柜门开合测试', body: '拍铰链调节前后的门缝' };
    vi.mocked(loadPriorTopicSections).mockResolvedValueOnce([repeated]).mockResolvedValueOnce([repeated]);
    const draft = '## 选题1：柜门开合测试\n拍铰链调节前后的门缝\n\n## 选题2：抽屉满载对比\n对比不同承重时的抽拉动作';
    const repair = '## 选题1：层板高度调整\n移动层板前后试放同一只高瓶';
    const done = ev({ event: 'message_end', conversation_id: 'c1' });
    mockDify(difyStream([msg(draft), done]), difyStream([msg(repair), done]));
    const res = await POST(new Request('http://x/api/dify/stream', {
      method: 'POST',
      body: JSON.stringify({ taskType: '选题策划', query: '原始选题表单', profileId: 'p1', inputs: { topicCount: 2 } }),
    }) as any);
    expect(await readDifyStream(res)).toContain('抽屉满载对比');
    expect(difyCalls).toHaveLength(1);
    expect(difyCalls[0].body.query).toContain('原始选题表单');
    expect(incrementUsageServer).toHaveBeenCalledTimes(1);
  });
});

describe('流式接口：和 Dify 之间断了，把全文取回来', () => {
  it('半路断线：等 Dify 写完，整篇补给页面', async () => {
    vi.mocked(waitForDifyMessage).mockResolvedValue({ status: 'done', answer: '完整的一万字' });
    mockDify(difyStream([msg('完整的')], { breakAfter: true }));
    const res = await call('账号定位');
    expect(await readDifyStream(res)).toBe('完整的一万字');
    expect(waitForDifyMessage).toHaveBeenCalledWith('c1', 'm1', 'u1');
    expect(incrementUsageServer).toHaveBeenCalledTimes(1);
  });

  it('取不回来：告诉用户断了，不装作写完', async () => {
    vi.mocked(waitForDifyMessage).mockResolvedValue({ status: 'pending' });
    mockDify(difyStream([msg('半截')], { breakAfter: true }));
    await expect(readDifyStream(await call('账号定位'))).rejects.toThrow('连接断了');
    expect(incrementUsageServer).not.toHaveBeenCalled();
  });

  it('浏览器半路走了：脚本仍读完并确认次数，同档案创作可接着写', async () => {
    mockDify(
      difyStream([msg('一'), msg('二'), msg('三'), ev({ event: 'message_end', conversation_id: 'c1', message_id: 'm1' })])
    );
    const res = await call('脚本生成');
    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();
    await vi.waitFor(() => expect(incrementUsageServer).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(saveDifyConversationId).toHaveBeenCalledWith('u1', 'c1', 'p1', '脚本生成', 'creation', 'script'));
  });

  it('响应头关掉 Nginx 缓冲，按事件流下发', async () => {
    mockDify(difyStream([msg('x'), ev({ event: 'message_end' })]));
    const res = await call('脚本生成');
    expect(res.headers.get('X-Accel-Buffering')).toBe('no');
    expect(res.headers.get('Content-Type')).toMatch(/^text\/event-stream/);
    await readDifyStream(res);
  });
});

/** 页面收到的流（已经是我们接口的格式） */
function pageStream(parts: string[], { breakAfter = false } = {}) {
  return difyStream(parts, { breakAfter });
}

describe('页面读流：和服务器之间断了，也能取回', () => {
  it('后台已完成时按任务取最终稿，并保留选题批次元数据', async () => {
    const taskId = 'a-task';
    const topicBatch = { requested: 3, count: 2, checked: true, removed: 1, replaced: 0 };
    const getTask = vi.fn(async () => Response.json({ id: taskId, stage: 'final_save', status: 'completed',
      latest: { kind: 'final', version: 2, result: '核对后的正文', metadata: { topicBatch } } }));
    vi.stubGlobal('fetch', getTask);
    const onTopicBatch = vi.fn();
    const onFinalSaved = vi.fn();
    const stream = difyStream([ev({ event: 'task_accepted', taskId }), msg('草稿'), ev({ event: 'processing_detached', taskId })]);
    await expect(readDifyStream(stream, { onTopicBatch, onFinalSaved })).resolves.toBe('核对后的正文');
    expect(getTask).toHaveBeenCalledWith('/api/generation-tasks/a-task', expect.objectContaining({ cache: 'no-store' }));
    expect(onTopicBatch).toHaveBeenCalledWith(topicBatch);
    expect(onFinalSaved).toHaveBeenCalledWith(true);
  });

  it('后台失败时展示已存草稿，且不报完成', async () => {
    const taskId = 'a-task';
    const onChunk = vi.fn();
    const onFinalSaved = vi.fn();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ id: taskId, stage: 'post_processing', status: 'partial_saved',
      latest: { kind: 'draft', version: 1, result: '已保存的草稿' }, error_message: '核对未完成' })));
    const stream = difyStream([ev({ event: 'task_accepted', taskId }), ev({ event: 'processing_detached', taskId })]);
    await expect(readDifyStream(stream, { onChunk, onFinalSaved })).rejects.toThrow('核对未完成');
    expect(onChunk).toHaveBeenCalledWith('', '已保存的草稿');
    expect(onFinalSaved).not.toHaveBeenCalled();
  });
  it('心跳行跳过，正文照常拼', async () => {
    const got = await readDifyStream(pageStream([': ping\n\n', msg('甲'), ': ping\n\n', msg('乙'), ev({ event: 'message_end' })]));
    expect(got).toBe('甲乙');
  });

  it('message_replace 整篇替换', async () => {
    const got = await readDifyStream(
      pageStream([msg('半'), ev({ event: 'message_replace', answer: '全文' }), ev({ event: 'message_end' })])
    );
    expect(got).toBe('全文');
  });

  it('没有结束标记就断了：按消息 id 去取回全文', async () => {
    const f = vi.fn(async (_url: string) => new Response(JSON.stringify({ status: 'done', answer: '一万字全文' })));
    vi.stubGlobal('fetch', f);
    const onRecovering = vi.fn();
    const onChunk = vi.fn();
    const got = await readDifyStream(pageStream([msg('一万')], { breakAfter: true }), { onRecovering, onChunk });
    expect(got).toBe('一万字全文');
    expect(onRecovering).toHaveBeenCalledTimes(1);
    expect(onChunk).toHaveBeenLastCalledWith('', '一万字全文');
    expect(f.mock.calls[0][0]).toBe('/api/dify/recover?conversationId=c1&messageId=m1');
  });

  it('流"正常"关掉但没有结束标记，同样当断线处理', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ status: 'done', answer: '全' }))));
    expect(await readDifyStream(pageStream([msg('半')]))).toBe('全');
  });

  it('没有消息 id 的老格式：流结束就算写完，不去续取', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    const got = await readDifyStream(pageStream([ev({ answer: '老格式' })]));
    expect(got).toBe('老格式');
    expect(f).not.toHaveBeenCalled();
  });

  it('报错事件：抛出给用户看的话，不去续取', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    await expect(
      readDifyStream(pageStream([msg('x'), ev({ event: 'error', message: '这次要处理的内容太长了' })]))
    ).rejects.toBeInstanceOf(DifyStreamError);
    expect(f).not.toHaveBeenCalled();
  });

  it('续取：还在写就接着等，写完再返回；网络没恢复也接着等', async () => {
    let n = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        n++;
        if (n === 1) throw new TypeError('Failed to fetch');
        if (n === 2) return new Response(JSON.stringify({ status: 'pending' }));
        return new Response(JSON.stringify({ status: 'done', answer: 'ok' }));
      })
    );
    expect(await recoverDifyAnswer('c', 'm', { intervalMs: 1 })).toBe('ok');
    expect(n).toBe(3);
  });

  it('续取：等到超时就放弃，页面提示已显示的部分可以先复制', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ status: 'pending' }))));
    expect(await recoverDifyAnswer('c', 'm', { timeoutMs: 20, intervalMs: 5 })).toBeNull();
  });

  it('续取：Dify 那边也失败了，直接报错不再等', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ status: 'error', message: 'x' }))));
    await expect(recoverDifyAnswer('c', 'm', { intervalMs: 1 })).rejects.toBeInstanceOf(DifyStreamError);
  });
});

describe('续取接口', () => {
  it('按登录用户去查，只能取自己的', async () => {
    const { GET } = await import('@/app/api/dify/recover/route');
    const { fetchDifyMessage } = await import('@/lib/dify-recover');
    const res = await GET(new Request('http://x/api/dify/recover?conversationId=c1&messageId=m1'));
    expect(await res.json()).toEqual({ status: 'done', answer: '全文' });
    expect(fetchDifyMessage).toHaveBeenCalledWith('c1', 'm1', 'u1');
  });

  it('缺编号直接 400', async () => {
    const { GET } = await import('@/app/api/dify/recover/route');
    expect((await GET(new Request('http://x/api/dify/recover?conversationId=c1'))).status).toBe(400);
  });

  it('查 Dify：正文非空才算写完；报错就是报错；别人的会话查不到', async () => {
    const real = await vi.importActual<typeof import('@/lib/dify-recover')>('@/lib/dify-recover');
    const reply = (data: object[]) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data }))));

    reply([{ id: 'm1', answer: '', status: 'normal' }]);
    expect(await real.fetchDifyMessage('c1', 'm1', 'u1')).toEqual({ status: 'pending' });

    reply([{ id: 'm0', answer: '别的' }, { id: 'm1', answer: '写完了', status: 'normal' }]);
    expect(await real.fetchDifyMessage('c1', 'm1', 'u1')).toEqual({ status: 'done', answer: '写完了' });

    reply([{ id: 'm1', answer: '', status: 'error', error: 'boom' }]);
    expect(await real.fetchDifyMessage('c1', 'm1', 'u1')).toEqual({ status: 'error', message: 'boom' });

    const f = vi.fn(async () => new Response('not found', { status: 404 }));
    vi.stubGlobal('fetch', f);
    expect(await real.fetchDifyMessage('c1', 'm1', 'u1')).toEqual({ status: 'missing' });
    // user 参数就是登录用户——Dify 按它隔离会话
    expect(String((f.mock.calls[0] as any[])[0])).toMatch(/conversation_id=c1&user=u1/);
  });
});

describe('追问接口也不再吞报错', () => {
  const chat = readCode('app/api/dify/chat/route.ts');

  it('报错换成能看懂的话转发', () => {
    expect(chat).toMatch(/const failure = difyEventError\(data\)\s*if \(failure\) \{/);
    expect(chat).toMatch(/JSON\.stringify\(\{ event: 'error', message: friendlyDifyError\(failure\) \}\)/);
  });


  it('新选题上游报错时保留已有草稿，不发送空替换事件', () => {
    expect(chat).not.toMatch(/sendEvent\(\{ event: 'message_replace', answer: '', topic_draft: true \}\)/);
    expect(chat).toMatch(/if \(askingNewTopics && answerText\.trim\(\)\) \{\s*await checkpointDraft\(true\);\s*await checkpointPromise;\s*sendEvent\(\{ event: 'partial_saved'/);
  });

  it('关掉 Nginx 缓冲', () => {
    expect(chat).toMatch(/'X-Accel-Buffering': 'no'/);
  });
});

/** 把接口返回的 SSE 拆成事件对象（心跳注释行跳过） */
async function sseEvents(res: Response): Promise<any[]> {
  return (await res.text())
    .split('\n\n')
    .filter((block) => block.startsWith('data: '))
    .map((block) => JSON.parse(block.slice(6)));
}

describe('需要校对的任务也边生成边显示', () => {
  it('标题封面：每段正文单独下发，结束时没改动就不补发整篇', async () => {
    mockDify(difyStream([msg('1. 标题一\n'), msg('2. 标题二'), ev({ event: 'message_end', conversation_id: 'c1', message_id: 'm1' })]));
    const evs = await sseEvents(await call('标题封面'));
    const pieces = evs.filter((e) => e.event === undefined && typeof e.answer === 'string').map((e) => e.answer);
    expect(pieces).toEqual(['1. 标题一\n', '2. 标题二']);
    expect(evs.some((e) => e.event === 'message_replace')).toBe(false);
    expect(evs.some((e) => e.event === 'message_end')).toBe(true);
  });

  it('标题封面：结束前被改过（字数统计修正），整篇替换页面上的草稿，且排在结束标记之前', async () => {
    mockDify(difyStream([msg('1. 标题一\n字数：99'), ev({ event: 'message_end', conversation_id: 'c1', message_id: 'm1' })]));
    const evs = await sseEvents(await call('标题封面'));
    const replaces = evs.filter((e) => e.event === 'message_replace');
    expect(replaces.map((e) => e.answer)).toEqual(['1. 标题一\n- **字数**：3 字（不含标点和空格）']);
    expect(evs.findIndex((e) => e.event === 'message_replace')).toBeLessThan(evs.findIndex((e) => e.event === 'message_end'));
  });

  it('审稿优化：校对没通过，保留可复制草稿并标记后处理未完成', async () => {
    mockDify(
      difyStream([msg('未核对的审稿草稿'), ev({ event: 'message_end', conversation_id: 'c1', message_id: 'm1' })]),
      new Response('boom', { status: 500 })
    );
    const req = new Request('http://x/api/dify/stream', {
      method: 'POST',
      body: JSON.stringify({ taskType: '审稿优化', query: '请审稿', profileId: 'p1', draftContent: '原稿内容' }),
    });
    const evs = await sseEvents(await POST(req as any));
    expect(evs.some((e) => e.event === 'message_replace' && e.answer === '')).toBe(false);
    expect(evs.some((e) => e.event === 'partial_saved')).toBe(true);
    expect(evs.some((e) => e.event === 'error')).toBe(true);
    expect(evs.findIndex((e) => e.event === 'partial_saved')).toBeLessThan(evs.findIndex((e) => e.event === 'error'));
  });
});

describe('认出报错', () => {
  it('线上那条"超出上下文"认得出来', () => {
    expect(isContextOverflowError(OVERFLOW)).toBe(true);
    expect(isContextOverflowError('prompt is too long: 210000 tokens > 200000 maximum')).toBe(true);
    expect(isContextOverflowError('rate limit')).toBe(false);
  });

  it('只有报错事件才算报错', () => {
    expect(difyEventError({ event: 'error', message: 'boom' })).toBe('boom');
    expect(difyEventError({ event: 'workflow_finished', data: { status: 'failed', error: 'e' } })).toBe('e');
    expect(difyEventError({ event: 'workflow_finished', data: { status: 'succeeded' } })).toBeNull();
    expect(difyEventError({ event: 'message', answer: 'error' })).toBeNull();
  });

  it('给用户的话不带英文堆栈', () => {
    for (const m of [OVERFLOW, 'rate limit', 'timeout', 'something else']) {
      expect(friendlyDifyError(m)).not.toMatch(/[A-Za-z]{4,}/);
    }
  });
});
