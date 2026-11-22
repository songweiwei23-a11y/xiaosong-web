import { requireUser } from '@/lib/api-guard';
import { getServiceSupabase } from '@/lib/admin-auth';
import { ACTIVE_GENERATION_STATUSES } from '@/lib/generation-scope';

export const dynamic = 'force-dynamic';

/**
 * 我最近 24 小时里还在跑、或者被打断的生成任务（界面还原阶段 2，2026-11-23）。
 *
 * 顶栏「xx 生成中」胶囊、侧边栏「生成中」小标、「要你处理」里的「生成任务被打断」都读这一个，
 * 只读、只看自己的、只返回几列摘要（不带正文）。原来的 GET /api/generation-tasks 必须指定板块，
 * 外壳要的是「全站现在有什么在跑」，所以单开一个。
 */
const INTERRUPTED = ['partial_saved', 'recoverable_failed'];

export async function GET() {
  const guard = await requireUser();
  if (!guard.ok) return guard.response!;
  const headers = { 'Cache-Control': 'private, no-store' };
  try {
    const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
    const { data, error } = await getServiceSupabase()
      .from('generation_tasks')
      .select('id,profile_id,feature,task_type,status,stage,created_at,updated_at')
      .eq('user_id', guard.userId!)
      .in('status', [...ACTIVE_GENERATION_STATUSES, ...INTERRUPTED])
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(10);
    if (error) throw error;
    return Response.json({ tasks: data ?? [] }, { headers });
  } catch {
    // 外壳上的提示，取不到就不显示，不打扰
    return Response.json({ tasks: [] , unavailable: true }, { headers });
  }
}
