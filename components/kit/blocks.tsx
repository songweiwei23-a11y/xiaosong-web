"use client";

import Link from "next/link";
import { Check, type LucideIcon } from "lucide-react";
import type { Tone } from "./tone";
import { Card, CardHeader, IconTile, cx } from "./primitives";

/**
 * 首页和列表页用的组合件：数据卡、待办、时间线（界面还原计划 3.3）。
 * 数据全部由页面传进来，这里不发请求。
 */

/* ---------------- 数据卡 ---------------- */

export function StatCard({ icon, tone = "violet", title, more, value, unit, word, footer, children, href }: {
  icon: LucideIcon;
  tone?: Tone;
  title: string;
  /** 右上角小字，如「看计划 ›」 */
  more?: React.ReactNode;
  /** 大数字 */
  value?: React.ReactNode;
  unit?: string;
  /** 不是数字而是一个词（如「分镜脚本」），紫色大字 */
  word?: string;
  /** 底部一行小字 */
  footer?: React.ReactNode;
  /** 底部的条、点、折线、按钮 */
  children?: React.ReactNode;
  /** 整张卡可点 */
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
        <IconTile icon={icon} tone={tone} size="sm" />
        {title}
        {more && <span className="ml-auto text-[11.5px]">{more}</span>}
      </div>
      {(value !== undefined || word) && (
        <div className="mt-2.5 flex items-baseline gap-1.5">
          {word ? (
            <b className="text-[24px] font-bold text-primary">{word}</b>
          ) : (
            <b className="text-[32px] font-bold leading-none tracking-tight tabular-nums text-foreground">{value}</b>
          )}
          {unit && <span className="text-[13px] text-muted-foreground">{unit}</span>}
        </div>
      )}
      <div className="mt-auto flex flex-col gap-2 pt-2">
        {children}
        {footer && <div className="text-[11.5px] text-muted-foreground">{footer}</div>}
      </div>
    </>
  );
  const cls = "flex min-h-[132px] flex-col px-5 py-4";
  return href ? (
    <Link href={href} className={cx("glass-panel glass-interactive rounded-[20px]", cls)}>{body}</Link>
  ) : (
    <Card className={cls}>{body}</Card>
  );
}

/* ---------------- 待办 ---------------- */

export interface TodoAction {
  label: string;
  href?: string;
  onClick?: () => void;
  /** 第一条通常是实心主色 */
  primary?: boolean;
}

export interface TodoEntry {
  key: string;
  icon: LucideIcon;
  tone: Tone;
  title: React.ReactNode;
  desc?: React.ReactNode;
  action?: TodoAction;
}

export function TodoList({ items, empty = "都处理完了" }: { items: TodoEntry[]; empty?: string }) {
  if (!items.length) return <p className="py-6 text-center text-[12.5px] text-muted-foreground">{empty}</p>;
  return (
    <ul>
      {items.map((t, i) => (
        <li key={t.key} className={cx("flex items-center gap-3 py-2.5", i > 0 && "border-t border-border")}>
          <IconTile icon={t.icon} tone={t.tone} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] font-semibold text-foreground">{t.title}</div>
            {t.desc && <div className="mt-0.5 truncate text-[12px] text-muted-foreground">{t.desc}</div>}
          </div>
          {t.action && <TodoButton {...t.action} />}
        </li>
      ))}
    </ul>
  );
}

function TodoButton({ label, href, onClick, primary }: TodoAction) {
  const cls = cx(
    "inline-flex h-[30px] shrink-0 items-center whitespace-nowrap rounded-[9px] px-3.5 text-[12.5px] font-semibold transition-colors",
    primary ? "bg-primary text-primary-foreground hover:opacity-90" : "bg-primary/12 text-primary hover:bg-primary/20",
  );
  return href ? <Link href={href} className={cls}>{label}</Link> : <button type="button" onClick={onClick} className={cls}>{label}</button>;
}

/** 「要你处理」卡：标题 + 红色计数 + 列表 */
export function TodoCard({ items, right, title = "要你处理", sub = "处理完这里就清空了" }: {
  items: TodoEntry[];
  right?: React.ReactNode;
  title?: string;
  sub?: string;
}) {
  return (
    <Card className="px-5 py-[18px]">
      <CardHeader title={title} count={items.length} sub={sub} right={right} />
      <div className="mt-2">
        <TodoList items={items} />
      </div>
    </Card>
  );
}

/* ---------------- 时间线 ---------------- */

export type DayState = "done" | "today" | "plan" | "publish" | "empty";

export interface TimelineDay {
  key: string;
  /** 「周一 11/23」 */
  label: string;
  state: DayState;
  /** 节点下的一行说明 */
  note: string;
}

const NODE: Record<DayState, string> = {
  done: "border-emerald-500 bg-emerald-500 text-white",
  today: "h-[22px] w-[22px] -mt-px border-[5px] border-primary bg-card",
  plan: "border-primary bg-primary/12",
  publish: "border-rose-500 bg-rose-500/15",
  empty: "border-border bg-card",
};

/** 7 天时间线：已完成绿勾、今天紫圈 + 「现在」、计划紫、要发玫红；手机上横向滚 */
export function WeekTimeline({ days }: { days: TimelineDay[] }) {
  const today = days.findIndex((d) => d.state === "today");
  const n = days.length || 1;
  const edge = 50 / n;
  const fillTo = today >= 0 ? ((today + 0.5) / n) * 100 : 0;
  return (
    <div className="overflow-x-auto">
      <div className="relative min-w-[640px] pt-6">
        <span aria-hidden className="absolute top-[34px] h-[3px] rounded-full bg-foreground/[0.08]" style={{ left: `${edge}%`, right: `${edge}%` }} />
        {today > 0 && (
          <span aria-hidden className="absolute top-[34px] h-[3px] rounded-full bg-gradient-to-r from-emerald-500 to-primary" style={{ left: `${edge}%`, width: `${fillTo - edge}%` }} />
        )}
        {today >= 0 && (
          <span className="absolute top-0 -translate-x-1/2 rounded-full bg-primary px-2 py-0.5 text-[10.5px] font-semibold text-primary-foreground" style={{ left: `${fillTo}%` }}>
            现在
          </span>
        )}
        <ol className="relative grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
          {days.map((d) => (
            <li key={d.key} className="flex flex-col items-center px-1.5 text-center">
              <span aria-hidden className={cx("box-border flex h-5 w-5 items-center justify-center rounded-full border-2", NODE[d.state])}>
                {d.state === "done" && <Check className="h-[11px] w-[11px]" strokeWidth={3} />}
              </span>
              <b className={cx("mt-2 text-[12px] font-semibold", d.state === "today" ? "text-primary" : "text-foreground")}>{d.label}</b>
              <span className="mt-0.5 line-clamp-2 text-[11.5px] text-muted-foreground">{d.note}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/** 时间线图例；页面按自己有的数据传（比如只记了发布日、没记拍摄日，就不写「计划拍」） */
export function TimelineLegend({ items }: { items?: readonly (readonly [string, string])[] }) {
  const it = items ?? ([
    ["bg-emerald-500", "已完成"],
    ["bg-primary", "今天 / 计划拍"],
    ["bg-rose-500", "要发布"],
  ] as const);
  return (
    <span className="flex items-center gap-3.5 text-[11.5px] text-muted-foreground">
      {it.map(([c, t]) => (
        <span key={t} className="flex items-center gap-1.5"><i className={cx("block h-2 w-2 rounded-full", c)} />{t}</span>
      ))}
    </span>
  );
}
