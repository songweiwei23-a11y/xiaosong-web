/**
 * 表单控件的共用样式。
 *
 * 抽成常量而不是每处写一遍长串类名：八个页面共几十个控件，散着写的结果
 * 就是圆角、内边距、聚焦环各不相同——改版前光 rounded 就有三种值，
 * 有的聚焦时用 focus:border-transparent（边框直接消失，反而看不出焦点在哪）。
 */

/*
 * 2026-11-23 界面还原阶段 4（设计稿 T2）：输入框统一成高 38、圆角 11、淡底（比卡片深一档），
 * 选项胶囊统一成高 32、圆角 10、选中淡紫底紫描边紫字（和 components/kit 的 Chip 同一个样子）。
 */
const BASE =
  "w-full rounded-[11px] border border-border bg-foreground/[0.03] text-[13px] text-foreground " +
  "placeholder:text-muted-foreground/70 transition-colors " +
  "focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

export const INPUT_CLS = `${BASE} px-3 py-2`;
export const SELECT_CLS = `${BASE} px-3 py-2`;
export const TEXTAREA_CLS = `${BASE} resize-none px-3.5 py-3 leading-relaxed`;

/** 可点选的小标签：平台、时长、元素等多处共用 */
export function chipCls(selected: boolean) {
  return `inline-flex min-h-8 items-center justify-center gap-1.5 rounded-[10px] border px-3 py-1 text-[12.5px] transition-colors ${
    selected
      ? "border-primary bg-primary/12 font-semibold text-primary"
      : "border-border bg-card/80 text-muted-foreground hover:border-primary/40 hover:text-foreground"
  }`;
}

/** 主操作按钮：整页只应有一个 */
export const PRIMARY_BTN =
  "btn-brand flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-[15px] font-semibold disabled:cursor-not-allowed";

/**
 * 各板块的「生成」按钮。
 *
 * 手机上表单在上、结果在下，表单又长——按钮放在表单最末，得往下划很久才找得到。
 * 这里让它在手机上贴着屏幕底部（sticky 只在表单那一段里生效，划到结果区就跟着走了，
 * 不会盖住结果）；电脑上左右两栏，还是原样放在表单末尾。
 */
export const GENERATE_BTN = `${PRIMARY_BTN} sticky bottom-3 z-10 shadow-lg shadow-black/25 lg:static lg:shadow-none`;

/** 次级按钮：复制、下载、保存这类 */
export const SECONDARY_BTN =
  "glass-panel glass-interactive flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-medium";
