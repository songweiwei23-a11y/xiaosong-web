"use client";

import type { LucideIcon } from "lucide-react";
import { STATUS_TAG, TONE_TILE, type Status, type Tone } from "./tone";

/**
 * 方案一「紫幕舞台」的基础件（界面还原计划 3.3，2026-11-23）。
 * 页面只拼装这些件，不再各写圆角、内边距、配色——第一版还原度上不去，
 * 就是因为每页各写各的，差一点点累积起来就不像稿子了。
 */

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

/** 卡片：圆角 20、浅色白卡柔和阴影、深色半透明紫卡（玻璃参数在 globals.css） */
export function Card({ className, children, as: Tag = "section", ...rest }: React.HTMLAttributes<HTMLElement> & { as?: "section" | "article" | "div" }) {
  return (
    <Tag className={cx("glass-panel rounded-[20px]", className)} {...rest}>
      {children}
    </Tag>
  );
}

/** 卡片头：图标小方块 + 标题 + 小字 + 右侧「更多」 */
export function CardHeader({ icon, tone = "violet", title, sub, right, count }: {
  icon?: LucideIcon;
  tone?: Tone;
  title: React.ReactNode;
  sub?: React.ReactNode;
  right?: React.ReactNode;
  /** 红色计数（如「要你处理 5」） */
  count?: number;
}) {
  return (
    <div className="flex items-center gap-2">
      {icon && <IconTile icon={icon} tone={tone} size="sm" />}
      <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>
      {typeof count === "number" && count > 0 && <CountBadge n={count} />}
      {sub && <span className="text-[12px] text-muted-foreground">{sub}</span>}
      {right && <div className="ml-auto flex items-center gap-2 text-[12px] text-muted-foreground">{right}</div>}
    </div>
  );
}

/** 图标小方块：只能用 5 种颜色 */
export function IconTile({ icon: Icon, tone = "violet", size = "md", className }: {
  icon: LucideIcon;
  tone?: Tone;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const box = size === "sm" ? "h-[26px] w-[26px] rounded-lg" : size === "lg" ? "h-10 w-10 rounded-xl" : "h-[34px] w-[34px] rounded-[11px]";
  const ic = size === "sm" ? "h-[15px] w-[15px]" : size === "lg" ? "h-5 w-5" : "h-[17px] w-[17px]";
  return (
    <span aria-hidden className={cx("flex shrink-0 items-center justify-center", box, TONE_TILE[tone], className)}>
      <Icon className={ic} />
    </span>
  );
}

/** 状态小标签 */
export function Tag({ status = "neutral", children, className }: { status?: Status; children: React.ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center whitespace-nowrap rounded-[7px] px-2 py-0.5 text-[11.5px]", status !== "neutral" && "font-semibold", STATUS_TAG[status], className)}>
      {children}
    </span>
  );
}

/** 红色计数 */
export function CountBadge({ n }: { n: number }) {
  return (
    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11.5px] font-semibold tabular-nums text-white">
      {n}
    </span>
  );
}

/** 编号小方块（表单分段、步骤） */
export function NumBadge({ n, active = false, done = false }: { n: number | string; active?: boolean; done?: boolean }) {
  return (
    <span
      aria-hidden
      className={cx(
        "flex h-5 w-5 shrink-0 items-center justify-center rounded-[7px] text-[11px] font-bold tabular-nums",
        done || active ? "bg-primary text-primary-foreground" : "bg-primary/12 text-primary",
      )}
    >
      {n}
    </span>
  );
}

/** 选项胶囊：高 32、圆角 10、选中淡紫底紫描边紫字 */
export function Chip({ selected = false, children, onClick, disabled, title }: {
  selected?: boolean;
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-pressed={selected}
      className={cx(
        "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[10px] border px-3 text-[12.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        selected
          ? "border-primary bg-primary/12 font-semibold text-primary"
          : "border-border bg-card/80 text-muted-foreground hover:border-primary/40 hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

/** 段内切换（如「四大脚本 / 起号 36 计」） */
export function Segmented<T extends string>({ options, value, onChange, full = false, label }: {
  options: { value: T; label: React.ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  full?: boolean;
  label?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cx("flex rounded-[11px] border border-border bg-foreground/[0.03] p-[3px]", full ? "w-full" : "w-fit")}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cx(
              "h-[30px] rounded-lg px-3.5 text-[12.5px] transition-colors",
              full && "flex-1",
              on ? "bg-card font-semibold text-primary shadow-[0_1px_3px_rgb(40_30_90_/_0.12)]" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** 细进度条；warn 时变琥珀 */
export function Meter({ value, max = 100, warn = false, className }: { value: number; max?: number; warn?: boolean; className?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className={cx("h-1.5 overflow-hidden rounded-full bg-foreground/[0.08]", className)} role="presentation">
      <div className={cx("h-full rounded-full", warn ? "bg-amber-500" : "bg-primary")} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** 分段彩条（本周发布：已发绿、待拍琥珀、写作中淡紫、空灰） */
export function Segments({ parts }: { parts: ("done" | "warn" | "doing" | "empty")[] }) {
  const cls = { done: "bg-emerald-500", warn: "bg-amber-500", doing: "bg-primary/55", empty: "bg-foreground/[0.08]" };
  return (
    <div className="flex gap-[5px]" role="presentation">
      {parts.map((p, i) => <span key={i} className={cx("h-1.5 flex-1 rounded-full", cls[p])} />)}
    </div>
  );
}

/** 步骤圆点（做完实心、当前半透、没做灰） */
export function StepDots({ total, done, current }: { total: number; done: number; current?: number }) {
  return (
    <div className="flex gap-[5px]" role="presentation">
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={cx("h-1.5 w-[22px] rounded-full", i < done ? "bg-primary" : i === current ? "bg-primary/45" : "bg-foreground/[0.08]")}
        />
      ))}
    </div>
  );
}

/** 迷你折线：传一串数，自动缩放；少于 2 个点不画 */
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return null;
  const w = 260, h = 38, pad = 4;
  const max = Math.max(...values), min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - pad - ((v - min) / span) * (h - pad * 2)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cx("h-[38px] w-full", className)} aria-hidden>
      {/* 颜色直接写变量：Tailwind 的 fill-primary/12 这类带透明度的 fill 类不会生成，会退成黑色 */}
      <path d={`${line} L${w} ${h} L0 ${h} Z`} fill="hsl(var(--primary) / 0.12)" />
      <path d={line} fill="none" stroke="hsl(var(--primary))" strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** 勾选框（结果卡片上的） */
export function CheckBox({ checked, onChange, label }: { checked: boolean; onChange?: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange?.(!checked)}
      className={cx(
        "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-[1.5px] transition-colors",
        checked ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/60",
      )}
    >
      {checked && (
        <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M20 6 9 17l-5-5" />
        </svg>
      )}
    </button>
  );
}

/** 三级按钮：主（渐变）/ 次（淡紫底）/ 描边 */
export function Button({ variant = "secondary", size = "md", className, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "outline";
  size?: "sm" | "md" | "lg";
}) {
  const sz = size === "lg" ? "h-[46px] rounded-[14px] px-5 text-[14.5px]" : size === "sm" ? "h-[30px] rounded-[9px] px-3 text-[12px]" : "h-[34px] rounded-[10px] px-3.5 text-[12.5px]";
  const v =
    variant === "primary"
      ? "btn-brand font-semibold"
      : variant === "secondary"
        ? "bg-primary/12 font-semibold text-primary hover:bg-primary/20"
        : "border border-border bg-card/80 text-foreground hover:border-primary/40";
  return (
    <button type="button" className={cx("inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50", sz, v, className)} {...rest}>
      {children}
    </button>
  );
}
