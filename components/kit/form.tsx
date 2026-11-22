"use client";

import { Sparkles } from "lucide-react";
import { Card, NumBadge, cx } from "./primitives";

/**
 * 创作工作区左栏的表单件（界面还原计划 T2，2026-11-23）：
 * 一整张白卡，头部「填写条件 · 已带入 N 项」，中间编号分段，底部吸底的渐变生成按钮。
 */

export function FormCard({ title = "填写条件", autoNote, footer, children, className }: {
  title?: string;
  /** 右上角紫色小字，如「已从账号档案带入 6 项」 */
  autoNote?: React.ReactNode;
  /** 吸底区（GenerateFooter） */
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cx("flex flex-col overflow-hidden", className)}>
      <div className="flex items-center gap-2 border-b border-border px-5 pb-3 pt-4">
        <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>
        {autoNote && (
          <span className="ml-auto flex items-center gap-1 text-[11.5px] text-primary">
            <Sparkles className="h-[13px] w-[13px]" aria-hidden />
            {autoNote}
          </span>
        )}
      </div>
      <div className="flex-1 px-5">{children}</div>
      {footer}
    </Card>
  );
}

/** 编号分段：淡紫编号块 + 段名 + 右侧小字，段与段之间虚线 */
export function FormSection({ n, title, hint, children }: {
  n?: number;
  title: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="border-b border-dashed border-border py-3.5 last:border-b-0">
      <div className="mb-2.5 flex items-center gap-2 text-[13px] font-semibold text-foreground">
        {n !== undefined && <NumBadge n={n} />}
        {title}
        {hint && <small className="ml-auto text-[11.5px] font-normal text-muted-foreground">{hint}</small>}
      </div>
      {children}
    </div>
  );
}

/** 从上一步带过来的内容：淡紫底小卡 */
export function CarriedCard({ from, title, children }: { from: React.ReactNode; title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="rounded-[14px] bg-primary/12 px-3.5 py-3">
      <div className="text-[11.5px] text-muted-foreground">{from}</div>
      <div className="mb-1.5 mt-0.5 text-[14px] font-semibold text-foreground">{title}</div>
      {children}
    </div>
  );
}

/** 吸底生成区：渐变大按钮 + 一行说明（约多久、扣几次） */
export function GenerateFooter({ label, note, onClick, disabled, busy, busyLabel = "生成中…", type = "button" }: {
  label: React.ReactNode;
  note?: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  busy?: boolean;
  busyLabel?: string;
  type?: "button" | "submit";
}) {
  return (
    <div className="sticky bottom-0 border-t border-border bg-card/90 px-5 pb-4 pt-3.5 backdrop-blur">
      <button
        type={type}
        onClick={onClick}
        disabled={disabled || busy}
        className="btn-brand flex h-[46px] w-full items-center justify-center gap-2 rounded-[14px] text-[14.5px] font-bold disabled:cursor-not-allowed"
      >
        {!busy && <Sparkles className="h-[17px] w-[17px]" aria-hidden />}
        {busy ? busyLabel : label}
      </button>
      {note && <p className="mt-2 text-center text-[11.5px] text-muted-foreground">{note}</p>}
    </div>
  );
}
