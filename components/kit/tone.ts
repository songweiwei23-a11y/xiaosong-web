/**
 * 图标小方块的 5 种颜色（界面还原计划 3.1，2026-11-23）。
 *
 * 全站的彩色只出现在：横幅、主按钮、图标小方块、状态。图标小方块原来各页自己写
 * `bg-sky-500/12 text-sky-500` 这类类名，颜色、透明度、深色下的字色各不相同。
 * 统一成这 5 种，页面只说「用哪种」，不再自己配色。
 *
 * 类名必须原样写在这里（Tailwind 只认源码里出现过的完整类名）。
 */
export type Tone = "violet" | "amber" | "rose" | "sky" | "emerald";

export const TONE_TILE: Record<Tone, string> = {
  violet: "bg-violet-100 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300",
  amber: "bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300",
  rose: "bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300",
  sky: "bg-sky-100 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300",
  emerald: "bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
};

/** 状态标签：完成 / 提醒 / 要发 / 中性 / 主色 */
export type Status = "ok" | "warn" | "danger" | "neutral" | "primary";

export const STATUS_TAG: Record<Status, string> = {
  ok: "bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
  warn: "bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300",
  danger: "bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300",
  neutral: "border border-border bg-foreground/[0.03] text-muted-foreground",
  primary: "bg-primary/12 text-primary",
};
