/**
 * 正文完成必须立即交付；平台质量检查转后台后不得影响结果或其它板块创作。
 */
import { describe, expect, it } from 'vitest';
import { readDifyStream, FINISHING_NOTE } from '@/lib/sse-stream';
import { readCode } from './helpers/source';

function sse(events: Record<string, unknown>[]): Response {
  const body = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('');
  return new Response(new ReadableStream({
    start(c) { c.enqueue(new TextEncoder().encode(body)); c.close(); },
  }));
}

describe('readDifyStream：draft_done', () => {
  it('正文写完会立刻回调，随后正常结束', async () => {
    const seen: string[] = [];
    const full = await readDifyStream(sse([
      { answer: '方向一', conversation_id: 'c', message_id: 'm' },
      { answer: '，方向二' },
      { event: 'draft_done' },
      { event: 'message_end', conversation_id: 'c', message_id: 'm' },
    ]), {
      onDraftDone: (draft) => seen.push(`draft:${draft}`),
      onChunk: (_p, all) => seen.push(`chunk:${all}`),
    });
    expect(seen).toContain('draft:方向一，方向二');
    expect(full).toBe('方向一，方向二');
  });

  it('旧接口没有 draft_done 时仍兼容', async () => {
    let called = false;
    const full = await readDifyStream(sse([{ answer: '稿子', conversation_id: 'c', message_id: 'm' }, { event: 'message_end' }]), { onDraftDone: () => { called = true; } });
    expect(called).toBe(false);
    expect(full).toBe('稿子');
  });
});

describe('服务端：正文写完立即交付，审核转入后台', () => {
  const route = readCode('app/api/dify/stream/route.ts');
  const processing = readCode('lib/generation-processing.ts');

  it('不在主流同步调用二次审核/修复，并发出后台审核事件', () => {
    const at = route.indexOf("send({ event: 'draft_done' })");
    expect(at).toBeGreaterThan(route.indexOf("stages.push({ stage: 'generate'"));
    expect(route).not.toContain('await processGeneration(');
    expect(route).not.toContain('await queueGenerationWork(');
    expect(route).toContain("event: 'review_queued'");
  });

  it('原有审核能力保留在独立模块，供后台 worker 逐步接管', () => {
    for (const s of ["traced('review_verify'", "traced('detail_check'", "traced('fact_fix'", 'repairYears(', 'repairReality(']) expect(processing).toContain(s);
    expect(route).toContain("event: 'message_end'");
  });
});

describe('结果区：后台检查不阻塞正文', () => {
  it('仍展示结果旁的提示，但不自动发起模型修复', () => {
    const panel = readCode('components/workspace/ResultPanel.tsx');
    expect(panel).toMatch(/const pending = isGenerating \|\| !!finishing/);
    expect(panel).toMatch(/body && !pending && \(\s*<FactCheckNotice/);
    expect(panel).toContain('autoFix={false}');
    expect(FINISHING_NOTE).toMatch(/正在核对/);
  });
});
