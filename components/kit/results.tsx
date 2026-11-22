"use client";

import Link from "next/link";
import { Check, X, type LucideIcon } from "lucide-react";
import type { Tone } from "./tone";
import { Card, CheckBox, IconTile, Tag, cx } from "./primitives";

/**
 * 结果区和列表页的组合件（界面还原计划 3.3、T2–T7，2026-11-23）。
 * 只管长相；勾选、收藏、带去下一步这些逻辑仍在各页面（lib/creation-items 等）。
 */

/* ---------------- 结果工具条 ---------------- */

export function ResultToolbar({ title, meta, children }: { title: React.ReactNode; meta?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <Card className="flex flex-wrap items-center gap-2.5 px-[18px] py-3.5">
      <h3 className="text-[16px] font-semibold text-foreground">{title}</h3>
      {meta && <span className="text-[12px] text-muted-foreground">{meta}</span>}
      <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>
    </Card>
  );
}

/* ---------------- 可勾选的结果卡（选题、方向、标题……） ---------------- */

export interface Cell { label: string; text: React.ReactNode }

export function PickCard({ no, title, tags, cells, checked, onCheck, actions, children }: {
  /** 「01」 */
  no?: string;
  title: React.ReactNode;
  tags?: { text: string; primary?: boolean }[];
  /** 四格要点（目的 / 开头 / 结构 / 结尾） */
  cells?: Cell[];
  checked?: boolean;
  onCheck?: (v: boolean) => void;
  /** 右侧图标按钮 */
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <Card as="article" className={cx("flex gap-3.5 px-[18px] py-4 transition-shadow", checked && "!border-primary shadow-[0_0_0_3px_hsl(var(--primary)/0.14)]")}>
      {onCheck && <CheckBox checked={!!checked} onChange={onCheck} label={`选择：${typeof title === "string" ? title : "这一条"}`} />}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2.5">
          {no && <span className="text-[12px] font-bold tabular-nums text-primary">{no}</span>}
          <b className="text-[15.5px] font-semibold leading-snug text-foreground">{title}</b>
        </div>
        {tags && tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {tags.map((t) => <Tag key={t.text} status={t.primary ? "primary" : "neutral"}>{t.text}</Tag>)}
          </div>
        )}
        {cells && cells.length > 0 && (
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {cells.map((c) => (
              <div key={c.label} className="rounded-xl bg-foreground/[0.04] px-3 py-2.5">
                <small className="mb-0.5 block text-[11px] text-muted-foreground">{c.label}</small>
                <span className="text-[12.5px] leading-relaxed text-foreground">{c.text}</span>
              </div>
            ))}
          </div>
        )}
        {children}
      </div>
      {actions && <div className="flex shrink-0 flex-col items-end gap-1.5">{actions}</div>}
    </Card>
  );
}

/** 卡片右侧的小图标按钮 */
export function IconAction({ icon: Icon, label, onClick, href }: { icon: LucideIcon; label: string; onClick?: () => void; href?: string }) {
  const cls = "flex h-8 w-8 items-center justify-center rounded-[10px] border border-border bg-card/80 text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary";
  return href ? (
    <Link href={href} aria-label={label} title={label} className={cls}><Icon className="h-[15px] w-[15px]" /></Link>
  ) : (
    <button type="button" onClick={onClick} aria-label={label} title={label} className={cls}><Icon className="h-[15px] w-[15px]" /></button>
  );
}

/* ---------------- 文档卡 ---------------- */

/**
 * 文档卡：给模型写的 Markdown 结果套统一样子——h2/h3 小节标题前自动编号紫方块、
 * 引用块淡紫底、正文 14px 行高 1.8。编号靠 CSS 计数器（globals.css 的 .kw-doc），
 * 不改 Markdown 原文，拆不出结构时也不会坏。
 */
export function DocCard({ title, children, className }: { title?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Card as="article" className={cx("kw-doc px-6 py-5", className)}>
      {title && <h4 className="mb-2.5 text-[17px] font-bold text-foreground">{title}</h4>}
      {children}
    </Card>
  );
}

/* ---------------- 维度卡（账号定位六维） ---------------- */

export function DimensionCard({ icon, tone, name, no, conclusion, reason, action }: {
  icon: LucideIcon;
  tone: Tone;
  name: string;
  no: string;
  conclusion: React.ReactNode;
  reason?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <Card as="article" className="flex min-h-[176px] flex-col gap-2 px-[18px] py-4">
      <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
        <IconTile icon={icon} tone={tone} size="sm" />
        {name}
        <span className="ml-auto text-[12px] font-bold text-primary">{no}</span>
      </div>
      <b className="text-[15px] font-semibold leading-normal text-foreground">{conclusion}</b>
      {reason && <p className="text-[12px] leading-relaxed text-muted-foreground"><em className="not-italic font-semibold text-foreground">理由：</em>{reason}</p>}
      {action && <div className="mt-auto">{action}</div>}
    </Card>
  );
}

/* ---------------- 作品行（创作进度） ---------------- */

export function WorkRow({ thumbIcon: ThumbIcon, thumbClass, title, tags, stages, current, right, highlight }: {
  thumbIcon: LucideIcon;
  /** 缩略块的渐变，如「from-violet-400 to-violet-700」 */
  thumbClass: string;
  title: React.ReactNode;
  tags?: React.ReactNode;
  /** 各环节：短名 + 是否做完 */
  stages: { name: string; done: boolean }[];
  /** 当前环节下标 */
  current?: number;
  right?: React.ReactNode;
  highlight?: boolean;
}) {
  return (
    <Card as="article" className={cx("flex items-center gap-4 px-[18px] py-3.5", highlight && "!border-primary shadow-[0_0_0_3px_hsl(var(--primary)/0.14)]")}>
      <span aria-hidden className={cx("flex h-16 w-[50px] shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white", thumbClass)}>
        <ThumbIcon className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <b className="truncate text-[15px] font-semibold text-foreground">{title}</b>
          {tags}
        </div>
        <ol className="mt-2.5 grid max-w-[560px] gap-1" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }}>
          {stages.map((s, i) => (
            <li key={s.name} className="text-center">
              <span className={cx("block h-1.5 rounded-full", i === current ? "bg-gradient-to-r from-violet-600 to-pink-400" : s.done ? "bg-primary/75" : "bg-foreground/[0.08]")} />
              <span className={cx("mt-1 block text-[10.5px]", i === current ? "font-bold text-primary" : "text-muted-foreground")}>{s.name}</span>
            </li>
          ))}
        </ol>
      </div>
      {right && <div className="flex w-[200px] shrink-0 flex-col items-end gap-2 text-right">{right}</div>}
    </Card>
  );
}

/* ---------------- 素材卡 ---------------- */

export function MaterialCard({ kind, kindStatus, source, date, title, children, footer }: {
  kind: string;
  kindStatus: "ok" | "warn" | "primary";
  source?: string;
  date?: string;
  title?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <Card as="article" className="flex flex-col gap-2.5 px-[18px] py-4">
      <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
        <Tag status={kindStatus}>{kind}</Tag>
        {source && <span>{source}</span>}
        {date && <span className="ml-auto">{date}</span>}
      </div>
      {title && <b className="text-[15px] font-semibold leading-normal text-foreground">{title}</b>}
      {children}
      {footer && <div className="flex items-center gap-1.5">{footer}</div>}
    </Card>
  );
}

/** 引用块（开头、金句） */
export function Quote({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl bg-primary/12 px-3.5 py-2.5 text-[14px] font-semibold leading-relaxed text-foreground">{children}</div>;
}

/* ---------------- 套餐卡 ---------------- */

/** 横幅 / 渐变卡上的图标块（半透明白） */
export function GlassIcon({ icon: Icon, size = "md" }: { icon: LucideIcon; size?: "md" | "lg" }) {
  return (
    <span aria-hidden className={cx("hero-glass flex shrink-0 items-center justify-center", size === "lg" ? "h-[50px] w-[50px] rounded-[15px]" : "h-11 w-11 rounded-[13px]")}>
      <Icon className={size === "lg" ? "h-6 w-6" : "h-[21px] w-[21px]"} />
    </span>
  );
}

export function PlanCard({ icon, tone, name, desc, price, period, features, badge, hot, action }: {
  icon: LucideIcon;
  tone: Tone;
  name: string;
  desc: string;
  price: string;
  period?: string;
  features: { text: string; on: boolean }[];
  badge?: string;
  /** 推荐卡：整张横幅渐变、上浮 */
  hot?: boolean;
  action: React.ReactNode;
}) {
  const body = (
    <>
      {badge && (
        <span className={cx("absolute right-4 top-4 rounded-full px-2.5 py-1 text-[11.5px] font-bold", hot ? "bg-white text-[hsl(var(--hero-ink))]" : "bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300")}>
          {badge}
        </span>
      )}
      {hot ? (
        <GlassIcon icon={icon} />
      ) : (
        <IconTile icon={icon} tone={tone} size="lg" />
      )}
      <h3 className="text-[20px] font-bold">{name}</h3>
      <p className={cx("-mt-2 text-[12.5px]", hot ? "text-white/80" : "text-muted-foreground")}>{desc}</p>
      <div className="flex items-baseline gap-1">
        <b className="text-[36px] font-extrabold tracking-tight tabular-nums">{price}</b>
        {period && <span className={cx("text-[13px]", hot ? "text-white/80" : "text-muted-foreground")}>{period}</span>}
      </div>
      <ul className="flex flex-col gap-2 text-[13px]">
        {features.map((f) => (
          <li key={f.text} className={cx("flex items-start gap-2", !f.on && !hot && "text-muted-foreground")}>
            <span className={cx("mt-px flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full", hot ? "bg-white/20" : f.on ? "bg-primary/12 text-primary" : "bg-foreground/[0.05]")}>
              {f.on ? <Check className="h-[11px] w-[11px]" strokeWidth={3} /> : <X className="h-[11px] w-[11px]" strokeWidth={3} />}
            </span>
            {f.text}
          </li>
        ))}
      </ul>
      <div className="mt-auto">{action}</div>
    </>
  );
  return hot ? (
    <article className="hero-surface relative flex min-h-[430px] -translate-y-2 flex-col gap-3.5 rounded-[20px] px-[22px] pb-5 pt-[22px]">{body}</article>
  ) : (
    <Card as="article" className="relative flex min-h-[430px] flex-col gap-3.5 px-[22px] pb-5 pt-[22px] text-foreground">{body}</Card>
  );
}
