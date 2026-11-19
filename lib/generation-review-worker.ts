import { randomUUID } from 'node:crypto';
import { getServiceSupabase } from '@/lib/admin-auth';
import { runQualityChecks } from '@/lib/quality-checks';

export type GenerationReviewStatus = 'queued' | 'running' | 'completed' | 'failed';

export type GenerationReviewIssue = {
  kind: string;
  detail: string;
};

export type GenerationReview = {
  id: string;
  generation_task_id: string;
  source_version: number;
  status: GenerationReviewStatus;
  issues: GenerationReviewIssue[];
  summary: string | null;
  error_code: string | null;
  error_message: string | null;
  run_token: string | null;
  heartbeat_at: string | null;
};

const active = new Set<string>();
const STALE_MS = 4 * 60_000;

function summaryOf(issues: GenerationReviewIssue[]) {
  if (!issues.length) return '后台检查未发现需要标注的问题';
  const kinds = [...new Set(issues.map((issue) => issue.kind))];
  return `后台检查发现 ${issues.length} 处待核对：${kinds.join('、')}`;
}

/**
 * 后台审核只产生对应版本的标注，永远不能改写、隐藏或撤销已交付正文。
 * 迁移尚未部署或数据库短暂不可用时静默降级，不影响主生成体验。
 */
export async function queueGenerationReview(input: {
  taskId: string;
  userId: string;
  profileId: string | null;
  taskType: string;
  version: number;
  result: string;
  source?: string;
  initialIssues?: GenerationReviewIssue[];
}): Promise<void> {
  if (!input.result.trim()) return;
  try {
    const db = getServiceSupabase();
    const { data, error } = await db.from('generation_reviews').upsert({
      generation_task_id: input.taskId,
      source_version: input.version,
      user_id: input.userId,
      profile_id: input.profileId,
      task_type: input.taskType,
      source_result: input.result,
      source_material: input.source ?? '',
      issues: input.initialIssues ?? [],
      status: 'queued',
      updated_at: new Date().toISOString(),
    }, { onConflict: 'generation_task_id,source_version', ignoreDuplicates: true }).select('id').maybeSingle();
    if (error || !data?.id) return;
    void runGenerationReview(data.id).catch(() => {});
  } catch {
    // Review is intentionally best-effort; a result was already delivered.
  }
}

export async function runGenerationReview(reviewId: string): Promise<void> {
  if (active.has(reviewId)) return;
  active.add(reviewId);
  const token = randomUUID();
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  try {
    const db = getServiceSupabase();
    const now = () => new Date().toISOString();
    const { data: review, error } = await db.from('generation_reviews').update({
      status: 'running', run_token: token, heartbeat_at: now(), updated_at: now(), error_code: null, error_message: null,
    }).eq('id', reviewId).eq('status', 'queued').is('run_token', null)
      .select('id,user_id,source_result,source_material,task_type,profile_id').maybeSingle();
    if (error || !review) return;
    heartbeat = setInterval(() => {
      void db.from('generation_reviews').update({ heartbeat_at: now(), updated_at: now() })
        .eq('id', reviewId).eq('run_token', token).eq('status', 'running');
    }, 15_000);
    heartbeat.unref();
    const { data: profile } = review.profile_id
      ? await db.from('user_profiles').select('*').eq('id', review.profile_id).eq('user_id', review.user_id).maybeSingle()
      : { data: null };
    const issues: GenerationReviewIssue[] = runQualityChecks({
      output: review.source_result,
      profile: profile ?? (review.profile_id ? { id: review.profile_id } : null),
      taskType: review.task_type,
      source: review.source_material || undefined,
    }).issues;
    await db.from('generation_reviews').update({
      status: 'completed', issues, summary: summaryOf(issues), completed_at: now(), updated_at: now(), heartbeat_at: now(), run_token: null,
    }).eq('id', reviewId).eq('run_token', token).eq('status', 'running');
  } catch (error) {
    try {
      await getServiceSupabase().from('generation_reviews').update({
        status: 'failed', error_code: 'REVIEW_FAILED', error_message: error instanceof Error ? error.message.slice(0, 300) : '后台检查未完成',
        updated_at: new Date().toISOString(), run_token: null,
      }).eq('id', reviewId).eq('run_token', token);
    } catch { /* no-op: delivery never depends on review persistence */ }
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    active.delete(reviewId);
  }
}

/** Reclaim only abandoned reviews; completed generation tasks remain untouched. */
export async function scanGenerationReviews(): Promise<void> {
  try {
    const db = getServiceSupabase();
    const stale = new Date(Date.now() - STALE_MS).toISOString();
    await db.from('generation_reviews').update({ status: 'queued', run_token: null, updated_at: new Date().toISOString() })
      .eq('status', 'running').lt('heartbeat_at', stale);
    const { data } = await db.from('generation_reviews').select('id').eq('status', 'queued').is('run_token', null)
      .order('updated_at').limit(5);
    for (const row of data ?? []) void runGenerationReview(row.id).catch(() => {});
  } catch { /* migration may not be installed yet */ }
}
