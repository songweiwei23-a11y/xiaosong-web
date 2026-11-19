import { generationStageLabel } from '@/lib/sse-stream';
import type { useGenerationTask } from '@/hooks/useGenerationTask';

const labels: Record<string, string> = {
  accepted: '任务已提交', generating: '正在生成正文', draft_saved: '草稿已保存',
  post_processing: '正在处理草稿', completed: '最终稿已保存',
  partial_saved: '部分内容已保存', recoverable_failed: '处理已中断', permanent_failed: '生成失败',
};

export function GenerationTaskNotice({ state }: { state: ReturnType<typeof useGenerationTask> }) {
  const { task, taskError } = state;
  const review = task?.reviews?.find((item) => item.status === 'running' || item.status === 'queued')
    ?? task?.reviews?.find((item) => item.status === 'completed' || item.status === 'failed');
  const reviewText = review?.status === 'completed'
    ? review.summary
    : review?.status === 'failed'
      ? '后台检查未完成，当前结果仍可使用'
      : review
        ? '正文已交付，后台正在检查；发现问题会显示在结果旁'
        : null;
  if (!task && !taskError) return null;
  return (
    <div role="status" className="my-2 text-sm text-muted-foreground">
      {taskError || task?.error_message || reviewText || (task?.status === 'post_processing' ? generationStageLabel(task.stage) : labels[task?.status || '']) || '任务已提交'}
      {review?.status === 'completed' && review.issues?.length ? (
        <details className="mt-1.5 rounded-lg border border-amber-500/25 bg-amber-500/[0.05] px-3 py-2 text-[12px] text-foreground">
          <summary className="cursor-pointer">查看 {review.issues.length} 处待核对项</summary>
          <ul className="mt-1.5 list-disc space-y-1 pl-4">
            {review.issues.slice(0, 5).map((issue, index) => <li key={`${issue.kind ?? 'issue'}-${index}`}>{issue.detail || issue.kind || '待核对项'}</li>)}
          </ul>
        </details>
      ) : null}
      {(taskError || task?.status === 'recoverable_failed' || task?.status === 'partial_saved') && (
        <button type="button" className="ml-2 underline" onClick={() => void state.restoreLastTask()}>重新读取已存版本</button>
      )}
    </div>
  );
}
