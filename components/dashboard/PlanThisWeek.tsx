"use client";

import Link from "next/link";
import { useState } from "react";
import { startOfDay, type PlanItem } from "@/lib/publish-plan";
import { useShellStatus } from "@/components/shell/shellStatus";
import { Card, CardHeader, TimelineLegend, WeekTimeline, type DayState, type TimelineDay } from "@/components/kit";

const DAY = 86_400_000;
const WEEKDAY = ["日", "一", "二", "三", "四", "五", "六"];

/**
 * 首页「本周创作时间线」（体检 F2 的「本周要发」，2026-11-23 方案一阶段 3 改成设计稿的时间线）。
 *
 * 前 2 天 + 今天 + 后 4 天排成一条线：已经发了的打绿勾、今天紫圈、计划发布日玫红点，
 * 空着的天也画出来——一眼看出这周哪几天没排。原来没有计划就整块不出现，现在永远在。
 *
 * 只用真实记录的日期：发布日（published_at）和计划发布日（planned_at）。
 * 我们没有记「计划哪天拍」，所以图例不写「计划拍」。
 */
export function PlanThisWeek({ works }: { works: PlanItem[] }) {
  const { published } = useShellStatus();
  // 「今天」在这一次打开页面时定下来（渲染时不读时钟）
  const [today] = useState(() => startOfDay(Date.now()));

  const days: TimelineDay[] = Array.from({ length: 7 }, (_, k) => {
    const i = k - 2;
    const at = today + i * DAY;
    const d = new Date(at + 8 * 3600_000);
    const label = `${i === 0 ? "今天" : `周${WEEKDAY[d.getUTCDay()]}`} ${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
    const sameDay = (iso?: string | null) => !!iso && startOfDay(Date.parse(iso)) === at;
    const pub = (published ?? []).find((w) => sameDay(w.published_at));
    const plan = works.find((w) => w.shoot_status !== "published" && sameDay(w.planned_at));
    let state: DayState;
    let note: string;
    if (pub) { state = i === 0 ? "today" : "done"; note = `已发《${pub.title}》`; }
    else if (plan) { state = i === 0 ? "today" : i < 0 ? "empty" : "publish"; note = i < 0 ? `计划发《${plan.title}》，还没标已发` : `${i === 0 ? "今天" : ""}发《${plan.title}》`; }
    else { state = i === 0 ? "today" : "empty"; note = i < 0 ? "没发" : i === 0 ? "今天没排" : "空着，可以补一条"; }
    return { key: String(at), label, state, note };
  });

  return (
    <Card className="mb-4 px-5 py-[18px]">
      <CardHeader
        title="本周创作时间线"
        right={
          <>
            <TimelineLegend items={[["bg-emerald-500", "已发布"], ["bg-primary", "今天"], ["bg-rose-500", "计划发布"]]} />
            <Link href="/dashboard/works" className="ml-3 hover:text-primary">去创作进度排日子 ›</Link>
          </>
        }
      />
      <WeekTimeline days={days} />
    </Card>
  );
}
