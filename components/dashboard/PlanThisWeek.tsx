"use client";

import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { plannedThisWeek, planLabel, startOfDay, type PlanItem } from "@/lib/publish-plan";

const DAY = 86_400_000;

/**
 * 首页「本周要发」（体检 F2）：计划在 7 天内、还没发的作品。没有就不出现。
 *
 * 2026-11-22 方案一：从一张列表改成参考图里的「时间线」——今天起往后 7 天排成一条线，
 * 哪天要发就在那天的节点下面写上作品名。一眼看出这周哪几天空着。
 */
export function PlanThisWeek({ works }: { works: PlanItem[] }) {
  const items = plannedThisWeek(works);
  if (!items.length) return null;

  const today = startOfDay(Date.now());
  const days = Array.from({ length: 7 }, (_, i) => {
    const at = today + i * DAY;
    const list = items.filter((w) => startOfDay(new Date(w.planned_at!).getTime()) === at);
    const d = new Date(at + 8 * 3600_000);
    return { at, i, list, md: `${d.getUTCMonth() + 1}/${d.getUTCDate()}`, label: planLabel(new Date(at).toISOString()) };
  });

  return (
    <section className="glass-panel mb-5 rounded-[20px] p-5">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/12 text-primary"><CalendarDays className="h-4 w-4" /></span>
          本周要发
        </h2>
        <span className="text-[12px] text-muted-foreground">今天起 7 天 · {items.length} 条</span>
        <Link href="/dashboard/works" className="ml-auto text-[12px] text-muted-foreground hover:text-primary">去创作进度排日子 ›</Link>
      </div>

      {/* 手机上七列太挤，整条线横着滚 */}
      <div className="overflow-x-auto">
        <div className="relative min-w-[640px]">
          <span aria-hidden className="absolute left-[7.14%] right-[7.14%] top-[9px] h-[3px] rounded-full bg-foreground/[0.08]" />
          <ol className="relative grid grid-cols-[repeat(7,minmax(0,1fr))]">
            {days.map((d) => {
              const has = d.list.length > 0;
              return (
                <li key={d.at} className="flex flex-col items-center px-1.5 text-center">
                  <span
                    aria-hidden
                    className={`box-border h-[21px] w-[21px] rounded-full border-2 ${
                      d.i === 0
                        ? "border-[5px] border-primary bg-card"
                        : has
                          ? "border-rose-500 bg-rose-500/15"
                          : "border-border bg-card"
                    }`}
                  />
                  <span className={`mt-2 text-[12px] font-semibold ${d.i === 0 ? "text-primary" : "text-foreground"}`}>
                    {d.label} <span className="font-normal text-muted-foreground">{d.md}</span>
                  </span>
                  {has ? (
                    d.list.map((w) => (
                      <span key={w.id} className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-muted-foreground" title={w.title}>
                        发《{w.title}》
                      </span>
                    ))
                  ) : (
                    <span className="mt-1 text-[11.5px] text-muted-foreground/80">{d.i === 0 ? "今天没排" : "空着"}</span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
