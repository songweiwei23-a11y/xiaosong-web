/**
 * 创作主线：从「定这个月拍什么」到「起好标题」的六步。
 *
 * 2026-11-22 界面整改（方案一）：侧边栏给这六步标上 1–6 的编号，
 * 每个板块的页头横幅里画同一条流水线、点亮当前这一步——
 * 用户在哪个板块都看得出自己在整条链的第几步、下一步去哪。
 *
 * 只放「一条内容从无到有」必经的环节。拆解爆款、跨行业二创、审稿优化是可选的工具，
 * 起号开篇是新号前几条才做的一步（作品进度里也不算进度，见 lib/resume 的 OPTIONAL_STAGES），
 * 都不编号；它们的页头仍是同款横幅，只是不画流水线。
 */
export interface CreationStep {
  step: number;
  name: string;
  /** 流水线上的短名，横幅里一行要放下六步 */
  short: string;
  href: string;
}

export const CREATION_FLOW: readonly CreationStep[] = [
  { step: 1, name: '内容规划', short: '规划', href: '/dashboard/content-plan' },
  { step: 2, name: '创作方向', short: '方向', href: '/dashboard/direction' },
  { step: 3, name: '选题策划', short: '选题', href: '/dashboard/topic' },
  { step: 4, name: '脚本生成', short: '脚本', href: '/dashboard/script' },
  { step: 5, name: '分镜脚本', short: '分镜', href: '/dashboard/storyboard' },
  { step: 6, name: '标题封面', short: '标题', href: '/dashboard/title' },
];

/** 某个页面是主线的第几步；不在主线上返回 null */
export function creationStepOf(pathname: string | null | undefined): CreationStep | null {
  if (!pathname) return null;
  return CREATION_FLOW.find((s) => pathname === s.href || pathname.startsWith(`${s.href}/`)) ?? null;
}
