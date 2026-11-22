"use client";

import { AlertTriangle, Check, type LucideIcon } from "lucide-react";
import { Card, cx } from "./primitives";

/**
 * 结果区的三种状态（界面还原计划阶段 0「状态」稿，2026-11-23）：还没生成、生成中、没写成。
 */

export function EmptyPanel({ icon: Icon, title, desc, steps, className }: {
  icon: LucideIcon;
  title: string;
  desc?: string;
  /** 1–3 步小提示 */
  steps?: string[];
  className?: string;
}) {
  return (
    <Card className={cx("flex flex-col items-center px-8 py-10 text-center", className)}>
      <span aria-hidden className="hero-surface flex h-24 w-24 items-center justify-center rounded-[30px]">
        <Icon className="h-[42px] w-[42px]" strokeWidth={1.5} />
      </span>
      <h3 className="mb-1.5 mt-[18px] text-[17px] font-semibold text-foreground">{title}</h3>
      {desc && <p className="max-w-[380px] text-[13px] leading-relaxed text-muted-foreground">{desc}</p>}
      {steps && steps.length > 0 && (
        <ol className="mt-5 flex flex-wrap justify-center gap-2.5">
          {steps.map((s, i) => (
            <li key={s} className="w-[150px] rounded-xl bg-foreground/[0.04] px-3.5 py-2.5 text-left text-[12px] text-foreground">
              <b className="mb-0.5 block text-[11px] text-primary">第 {i + 1} 步</b>
              {s}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export type GenStepState = "done" | "now" | "todo";

export function GeneratingPanel({ title, meta, steps, partial, onStop }: {
  title: string;
  /** 「已用 42 秒 · 离开这页也会接着写」 */
  meta?: React.ReactNode;
  steps: { label: string; state: GenStepState }[];
  /** 已经写出来的一段 */
  partial?: React.ReactNode;
  onStop?: () => void;
}) {
  return (
    <Card className="px-6 py-6" aria-live="polite">
      <h3 className="flex items-center gap-2.5 text-[17px] font-semibold text-foreground">
        <span aria-hidden className="h-[22px] w-[22px] animate-spin rounded-full border-[3px] border-primary/15 border-t-primary motion-reduce:animate-none" />
        {title}
      </h3>
      {meta && <p className="mt-2 text-[11.5px] text-muted-foreground">{meta}</p>}
      <ol className="mt-3.5 flex flex-col gap-2.5">
        {steps.map((s) => (
          <li key={s.label} className={cx("flex items-center gap-2.5 text-[13px]", s.state === "todo" ? "text-muted-foreground" : "text-foreground", s.state === "now" && "font-semibold")}>
            {s.state === "done" ? (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white"><Check className="h-[11px] w-[11px]" strokeWidth={3} /></span>
            ) : s.state === "now" ? (
              <span className="box-border h-5 w-5 rounded-full border-[3px] border-primary" />
            ) : (
              <span className="box-border h-5 w-5 rounded-full border-2 border-border" />
            )}
            {s.label}
          </li>
        ))}
      </ol>
      {partial && (
        <div className="mt-4 rounded-2xl bg-foreground/[0.04] p-4">
          <div className="text-[12px] font-semibold text-foreground">已经写出来的</div>
          <div className="mt-2 text-[12.5px] leading-[1.8] text-foreground">{partial}</div>
          <div className="mt-2.5 h-3 w-[90%] animate-pulse rounded-md bg-primary/12" />
          <div className="mt-2.5 h-3 w-3/4 animate-pulse rounded-md bg-primary/12" />
        </div>
      )}
      {onStop && (
        <button type="button" onClick={onStop} className="mt-4 h-[34px] rounded-[10px] border border-border bg-card/80 px-3.5 text-[12.5px] text-foreground hover:border-primary/40">
          停止
        </button>
      )}
    </Card>
  );
}

export function FailedPanel({ title = "这次没写成", desc, tips, actions }: {
  title?: string;
  desc?: React.ReactNode;
  tips?: string[];
  actions?: React.ReactNode;
}) {
  return (
    <Card className="flex flex-col items-center px-7 py-8 text-center" role="alert">
      <span aria-hidden className="flex h-[72px] w-[72px] items-center justify-center rounded-[22px] bg-rose-500/12 text-rose-600 dark:text-rose-300">
        <AlertTriangle className="h-8 w-8" />
      </span>
      <h3 className="mb-1.5 mt-4 text-[17px] font-semibold text-foreground">{title}</h3>
      {desc && <p className="text-[13px] leading-relaxed text-muted-foreground">{desc}</p>}
      {tips && tips.length > 0 && (
        <div className="mt-4 w-full rounded-2xl bg-foreground/[0.04] px-3.5 py-3 text-left text-[12.5px] leading-[1.7] text-foreground">
          <b>可以这样：</b>
          <ul className="mt-1">{tips.map((t) => <li key={t}>· {t}</li>)}</ul>
        </div>
      )}
      {actions && <div className="mt-4 flex gap-2">{actions}</div>}
    </Card>
  );
}
