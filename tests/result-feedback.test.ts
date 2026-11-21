import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FEEDBACK_REASONS, parseFeedback, summarizeFeedback } from '@/lib/result-feedback';

const state = {
  insertError: null as { message: string } | null,
  inserted: [] as Record<string, unknown>[],
  ownerTables: new Map<string, Record<string, unknown>>(),
};

vi.mock('@/lib/api-guard', () => ({
  requireUser: async () => ({ ok: true, userId: 'user-1' }),
}));

vi.mock('@/lib/admin-auth', () => ({
  getServiceSupabase: () => ({
    from: (table: string) => {
      let query: Record<string, unknown> | null = null;
      const builder: any = {
        select: () => builder,
        eq: (_column: string, value: string) => { if (_column === 'id') query = state.ownerTables.get(`${table}:${value}`) ?? null; return builder; },
        in: () => builder,
        maybeSingle: async () => ({ data: query, error: null }),
        insert: async (row: Record<string, unknown>) => {
          if (table !== 'result_feedback') throw new Error('unexpected table ' + table);
          if (state.insertError) return { error: state.insertError };
          state.inserted.push(row);
          return { error: null };
        },
      };
      return builder;
    },
  }),
}));

const { POST } = await import('@/app/api/feedback/route');

const post = (body: unknown) =>
  POST(new Request('https://example.test/api/feedback', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }));

beforeEach(() => {
  state.insertError = null;
  state.inserted = [];
  state.ownerTables.clear();
});

describe('结果反馈：输入校验', () => {
  it('有用：不带原因；没用：原因只认白名单', () => {
    expect(parseFeedback({ board: 'script', rating: 1, reason: '太空太套话' })).toMatchObject({ board: 'script', rating: 1, reason: null });
    expect(parseFeedback({ board: 'script', rating: -1, reason: '太空太套话' })).toMatchObject({ board: 'script', rating: -1, reason: '太空太套话' });
    expect(parseFeedback({ board: 'script', rating: -1, reason: '随便写的' })).toMatchObject({ board: 'script', rating: -1, reason: null });
  });

  it('评价只认 1 和 -1；板块名只认小写字母和连字符', () => {
    expect(parseFeedback({ board: 'script', rating: 0 })).toBeNull();
    expect(parseFeedback({ board: 'script', rating: '1' })).toBeNull();
    expect(parseFeedback({ board: 'Script; drop', rating: 1 })).toBeNull();
    expect(parseFeedback({ board: 'deal-reason', rating: 1 })?.board).toBe('deal-reason');
    expect(parseFeedback(null)).toBeNull();
  });

  it('原因白名单非空', () => {
    expect(FEEDBACK_REASONS.length).toBeGreaterThanOrEqual(4);
  });
});

describe('结果反馈汇总', () => {
  it('有用占比、各板块好评差评、没用的原因按次数排', () => {
    const s = summarizeFeedback([
      { board: 'topic', rating: 1, reason: null },
      { board: 'topic', rating: -1, reason: '不对口' },
      { board: 'script', rating: -1, reason: '不对口' },
      { board: 'script', rating: -1, reason: null },
      { board: 'script', rating: 1, reason: null },
    ]);
    expect(s.total).toBe(5);
    expect(s.up).toBe(2);
    expect(s.down).toBe(3);
    expect(s.satisfaction).toBe(40);
    expect(s.byBoard[0]).toEqual({ board: 'script', up: 1, down: 2 });
    expect(s.reasons).toEqual([{ reason: '不对口', count: 2 }]);
  });

  it('没有数据时占比是 null，不算成 0%', () => {
    expect(summarizeFeedback([]).satisfaction).toBeNull();
  });
});

describe('结果反馈接口', () => {
  it('正常写入', async () => {
    const res = await post({ board: 'topic', rating: -1, reason: '不对口' });
    expect(res.status).toBe(200);
    // 没有档案、没有节选时，二期的三列是空的，原来的字段不变
    expect(state.inserted).toEqual([{ user_id: 'user-1', board: 'topic', rating: -1, reason: '不对口', profile_id: null, excerpt: null, control: null }]);
  });

  it('单题反馈携带稳定候选与作品关联，拒绝无效关联格式', async () => {
    const historyId = '11111111-1111-4111-8111-111111111111';
    const topicInstanceId = '22222222-2222-4222-8222-222222222222';
    const workId = '33333333-3333-4333-8333-333333333333';
    const generationTaskId = '44444444-4444-4444-8444-444444444444';
    state.ownerTables.set(`script_history:${historyId}`, { id: historyId });
    state.ownerTables.set(`topic_instances:${topicInstanceId}`, { id: topicInstanceId, history_id: historyId });
    state.ownerTables.set(`works:${workId}`, { id: workId });
    state.ownerTables.set(`generation_tasks:${generationTaskId}`, { id: generationTaskId });
    const res = await post({
      board: 'topic', rating: -1, reason: '有编造或事实不对', historyId, topicInstanceId,
      workId, generationTaskId, resultVersion: 2,
      eventId: '55555555-5555-4555-8555-555555555555',
    });
    expect(res.status).toBe(200);
    expect(state.inserted[0]).toMatchObject({ history_id: historyId, topic_instance_id: topicInstanceId, result_version: 2 });
    expect(parseFeedback({ board: 'topic', rating: 1, topicInstanceId: 'bad-id' })?.topicInstanceId).toBeNull();
  });

  it('伪造的 history、topic、work 或 task ID 不写入关联外键', async () => {
    const res = await post({
      board: 'topic', rating: 1,
      historyId: '11111111-1111-4111-8111-111111111111',
      topicInstanceId: '22222222-2222-4222-8222-222222222222',
      workId: '33333333-3333-4333-8333-333333333333',
      generationTaskId: '44444444-4444-4444-8444-444444444444',
    });
    expect(res.status).toBe(200);
    expect(state.inserted[0]).not.toHaveProperty('history_id');
    expect(state.inserted[0]).not.toHaveProperty('topic_instance_id');
    expect(state.inserted[0]).not.toHaveProperty('work_id');
    expect(state.inserted[0]).not.toHaveProperty('generation_task_id');
  });

  it('表还没建（迁移没跑）：返回 503 并说明未启用，不假装保存成功', async () => {
    state.insertError = { message: 'Could not find the table public.result_feedback in the schema cache' };
    const res = await post({ board: 'topic', rating: 1 });
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/暂时不可用/);
  });

  it('其它写入失败：返回 500，告诉用户没保存', async () => {
    state.insertError = { message: 'connection reset' };
    const res = await post({ board: 'topic', rating: 1 });
    expect(res.status).toBe(500);
    expect((await res.json()).error).toMatch(/没有保存/);
  });

  it('输入不合法：400，不写库', async () => {
    const res = await post({ board: 'topic', rating: 5 });
    expect(res.status).toBe(400);
    expect(state.inserted).toHaveLength(0);
  });
});
