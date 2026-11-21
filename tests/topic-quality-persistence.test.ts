import { describe, expect, it } from 'vitest';
import { readCode } from './helpers/source';

describe('稳定选题实例及归因安全', () => {
  it('逐题表外键和反馈去重迁移已注册', () => {
    const sql = readCode('supabase/migrations/20261120_topic_quality_instances.sql');
    const registry = readCode('lib/migration-registry.ts');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.topic_instances');
    expect(sql).toContain('UNIQUE(history_id, candidate_id)');
    expect(sql).toContain('result_feedback_user_event_uniq');
    expect(registry).toContain('20261120_topic_quality_instances.sql');
    expect(registry).toContain('"topic_instances"');
  });

  it('批次读取必须校验历史行归属当前用户', () => {
    const api = readCode('app/api/topics/route.ts');
    expect(api).toMatch(/eq\('id', historyId\)\.eq\('user_id', user\.id\)\.eq\('task_type', '选题策划'\)/);
    expect(api).toMatch(/\.eq\('history_id', historyId\)\.eq\('user_id', user\.id\)/);
  });

  it('反馈关联必须查当前 user_id，创建作品与改标题都不按客户端标题归因', () => {
    const feedback = readCode('app/api/feedback/route.ts');
    expect(feedback).toMatch(/selectOptional<\{ id: string; history_id: string \}>\('topic_instances'/);
    expect(feedback).toMatch(/eq\('user_id', userId\)/);
    expect(feedback).toMatch(/data\.history_id === input\.historyId/);
  });
});
