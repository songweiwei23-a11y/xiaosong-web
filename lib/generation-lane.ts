export const GENERATION_LANES = {
  '选题策划': 'topic',
  '创作方向': 'direction',
  '内容规划': 'content-plan',
  '脚本生成': 'script',
  '起号方案': 'growth',
  '开篇钩子': 'opening',
  '标题封面': 'title',
  '分镜脚本': 'storyboard',
  '审稿优化': 'review',
  '账号定位': 'positioning',
  '商业定位': 'business-positioning',
  '内容定位': 'content-positioning',
  '创作简报': 'creative-brief',
  '行业建议': 'industry-advice',
  '拆解爆款': 'breakdown',
  '跨行业二创': 'remix',
  '画布改写': 'canvas',
  '自由对话': 'free-chat',
} as const;

/**
 * 每个创作板块都拥有独立的 Dify 会话 lane。
 * 只有调用方显式携带 parent/continuation 时才应共享上下文，不能再按档案把
 * 选题、脚本、规划等隐式串到同一个会话里。
 */
export function generationLane(taskType: string): string {
  return GENERATION_LANES[taskType as keyof typeof GENERATION_LANES]
    ?? (taskType.trim().replace(/[^\w一-鿿-]+/g, '-').slice(0, 80) || 'default');
}
