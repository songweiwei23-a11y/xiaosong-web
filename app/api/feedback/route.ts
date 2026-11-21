import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/api-guard';
import { getServiceSupabase } from '@/lib/admin-auth';
import { parseFeedback } from '@/lib/result-feedback';
import { controlOfExcerpt } from '@/lib/learning-signals';
import { createRateLimiter } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const dailyLimited = createRateLimiter(24 * 3600_000, 300);

export async function POST(request: Request) {
  const guard = await requireUser();
  if (!guard.ok) return guard.response!;
  const userId = guard.userId!;

  if (dailyLimited(userId)) {
    return NextResponse.json({ error: '今天反馈的次数太多了，明天再来' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '请求格式不正确' }, { status: 400 });
  }
  const input = parseFeedback(body);
  if (!input) return NextResponse.json({ error: '反馈内容不正确' }, { status: 400 });

  const db = getServiceSupabase();
  // 如果实例迁移未部署，尽力跳过精确实例校验，仅保留其他仍可验证的关联。
  const selectOptional = async <T,>(table: string, selection: string, id: string): Promise<T | null> => {
    try {
      const { data, error } = await db.from(table).select(selection).eq('id', id).eq('user_id', userId).maybeSingle();
      return error ? null : (data as T | null);
    } catch { return null; }
  };
  // 每个关联都必须按登录用户验证，不能因 service_role 写入而接受客户端伪造的外键。
  let historyId: string | null = null;
  let topicInstanceId: string | null = null;
  let workId: string | null = null;
  let generationTaskId: string | null = null;
  if (input.historyId) {
    const data = await selectOptional<{ id: string }>('script_history', 'id', input.historyId);
    historyId = data?.id ?? null;
  }
  if (input.topicInstanceId) {
    const data = await selectOptional<{ id: string; history_id: string }>('topic_instances', 'id,history_id', input.topicInstanceId);
    if (data && (!input.historyId || data.history_id === input.historyId)) {
      topicInstanceId = data.id;
      historyId = data.history_id;
    }
  }
  if (input.workId) {
    const data = await selectOptional<{ id: string }>('works', 'id', input.workId);
    workId = data?.id ?? null;
  }
  if (input.generationTaskId) {
    const data = await selectOptional<{ id: string }>('generation_tasks', 'id', input.generationTaskId);
    generationTaskId = data?.id ?? null;
  }
  // 档案必须是本人的，否则不记到档案上（学习只看自己的档案）
  let profileId: string | null = null;
  if (input.profileId) {
    const { data: owned } = await db.from('user_profiles').select('id').eq('id', input.profileId).eq('user_id', userId).maybeSingle();
    profileId = owned ? input.profileId : null;
  }
  // 能对上生成记录，就记下这条是不是对照组生成的（对照组的反馈单独统计，不进偏好学习的主线）
  const control = input.excerpt ? await controlOfExcerpt(userId, input.excerpt) : null;

  const base = { user_id: userId, board: input.board, rating: input.rating, reason: input.reason };
  const exactColumns = Object.fromEntries(Object.entries({
    history_id: historyId,
    topic_instance_id: topicInstanceId,
    work_id: workId,
    generation_task_id: generationTaskId,
    result_version: input.resultVersion,
    event_id: input.eventId,
  }).filter(([, value]) => value !== null));
  const row = { ...base, profile_id: profileId, excerpt: input.excerpt, control, ...exactColumns };
  let { error } = await db.from('result_feedback').insert(row);
  // 新列未部署时精确归因暂不可用，仍兼容原反馈；客户端不得伪造关联。
  if (error?.code === '23505' && input.eventId && error.message.includes('result_feedback_user_event_uniq')) {
    return NextResponse.json({ success: true });
  }
  if (error && ['PGRST204', '42703'].includes(error.code) && /history_id|topic_instance_id|work_id|generation_task_id|result_version|event_id/i.test(error.message)) {
    ({ error } = await db.from('result_feedback').insert({ ...base, profile_id: profileId, excerpt: input.excerpt, control }));
  }
  // 二期的列还没加（迁移没跑）：照旧只存原来的字段，反馈照常保存，只是暂时学不到
  if (error && /profile_id|excerpt|control/i.test(error.message)) {
    ({ error } = await db.from('result_feedback').insert(base));
  }
  if (error) {
    console.error('[feedback] 写入失败:', error.message);
    const missing = /schema cache|does not exist|Could not find the table|column/i.test(error.message);
    return NextResponse.json(
      { error: missing ? '结果反馈暂时不可用，稍后再试' : '反馈没有保存，请稍后再试，还不行就刷新页面' },
      { status: missing ? 503 : 500 }
    );
  }
  return NextResponse.json({ success: true });
}
