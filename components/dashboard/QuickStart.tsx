"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BarChart3, Bookmark, Calendar, CheckCircle, Film, Play } from "lucide-react";
import { formatRelativeTime } from "@/lib/script-result-utils";
import { plannedThisWeek, startOfDay, toDateInput } from "@/lib/publish-plan";
import { getActiveProfileId } from "@/lib/active-profile";
import { DEFAULT_PROFILE_SCOPE } from "@/lib/profile-history";
import { useSetupProgress } from "@/hooks/useSetupProgress";
import { useShellStatus } from "@/components/shell/shellStatus";
import { buildTodos } from "@/components/shell/todos";
import { Card, CardHeader, Segments, Sparkline, StatCard, StepDots, TodoCard } from "@/components/kit";

/**
 * 首页数据区（方案一「紫幕舞台」，2026-11-23 阶段 3）。
 *
 * 原来这里是首屏三件事（2026-10-03）："接着上次""导入文案审稿""今天拍什么"三张快捷卡。
 * 11-23 产品方拍板（界面还原计划第七节第 1 条）：三件事并进设计稿的四张数据卡——
 * - 今天拍什么：第一张「本周发布」右上角，内容做完还没拍的去 /dashboard/works?group=toShoot
 * - 接着上次：第二张「接着上次 · 下一步」，点了直接到那条作品的下一步（带 ?work=）
 *   （顺序照设计稿：本周发布在前；横幅主按钮已经是「接着做 X」，这张不必抢第一）
 * - 导入文案审稿：「要你处理」卡右上角的按钮
 * 再加「本月已用」「素材库」两张，下面一行是「要你处理」和「上周发的 N 条」。
 * 数据：页面传进来的「接着上次」和待拍数；其余读外壳共用状态（components/shell），不重复取。
 */

export interface QuickResume { title: string; href: string; hint: string; at?: string }

const DAY = 86_400_000;

function weekStart(now = Date.now()) {
  const today = startOfDay(now);
  const dow = new Date(today + 8 * 3600_000).getUTCDay();
  return today - ((dow + 6) % 7) * DAY;
}

export function QuickStart({ loading, resume, toShoot }: {
  loading: boolean;
  resume: QuickResume | null;
  toShoot: { count: number; first: string | null };
}) {
  const shell = useShellStatus();
  const { steps } = useSetupProgress();
  const [daily, setDaily] = useState<number[] | null>(null);
  const [weekNew, setWeekNew] = useState<number | null>(null);

  useEffect(() => {
    let off = false;
    fetch("/api/usage/daily", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { days?: number[] } | null) => { if (!off && Array.isArray(d?.days)) setDaily(d!.days); })
      .catch(() => {});
    const pid = getActiveProfileId() || DEFAULT_PROFILE_SCOPE;
    fetch(`/api/library?limit=1&from=${toDateInput(new Date(weekStart()).toISOString())}&profileId=${encodeURIComponent(pid)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { total?: number } | null) => { if (!off && typeof d?.total === "number") setWeekNew(d.total); })
      .catch(() => {});
    return () => { off = true; };
  }, []);

  // 本周：已发（周一起）、计划还没发、做好了没拍
  const ws = weekStart();
  const pubThisWeek = (shell.published ?? []).filter((w) => w.published_at && Date.parse(w.published_at) >= ws).length;
  const plannedLeft = plannedThisWeek(shell.works ?? []).length;
  const writing = Math.max(0, plannedLeft - toShoot.count);
  const parts = [
    ...Array<"done">(pubThisWeek).fill("done"),
    ...Array<"warn">(Math.min(toShoot.count, plannedLeft)).fill("warn"),
    ...Array<"doing">(writing).fill("doing"),
  ];

  const current = shell.works?.[0] ?? null;
  const doneSteps = current ? current.stages.filter((s) => s.done || s.name === "选题策划").length : 0;
  const nextName = resume?.hint.replace(/^下一步：/, "") ?? "";
  const t = shell.quota?.tightest ?? null;
  const todos = shell.loaded ? buildTodos(shell, steps) : [];

  return (
    <div className="mb-4 space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={Calendar} tone="emerald" title="本周发布"
          more={<Link href={toShoot.count > 0 ? "/dashboard/works?group=toShoot" : "/dashboard/topic"} className="hover:text-primary">今天拍什么 ›</Link>}
          value={pubThisWeek} unit={`/ ${pubThisWeek + plannedLeft} 条`}
          footer={toShoot.count > 0 && toShoot.first
            ? <span className="block truncate">已发 {pubThisWeek} · 待拍 {toShoot.count}《{toShoot.first}》· 写作中 {writing}</span>
            : `已发 ${pubThisWeek} · 待拍 ${toShoot.count} · 写作中 ${writing}`}
        >
          {parts.length > 0 ? <Segments parts={parts} /> : <Segments parts={["empty", "empty", "empty", "empty", "empty"]} />}
        </StatCard>

        <StatCard
          icon={Film} title="接着上次 · 下一步" more="›" href={resume?.href ?? "/dashboard/direction"}
          word={loading ? "…" : resume ? nextName || "接着做" : "定方向"}
          footer={loading ? "" : resume
            ? <span className="block truncate">《{resume.title}》{resume.at && <> · <span suppressHydrationWarning>{formatRelativeTime(resume.at)}</span></>}</span>
            : "还没有做到一半的，从定方向开始"}
        >
          {current && <StepDots total={current.stages.length} done={doneSteps} current={doneSteps} />}
        </StatCard>

        <StatCard
          icon={BarChart3} tone="sky" title="本月已用" more={<Link href="/dashboard/account" className="hover:text-primary">明细 ›</Link>}
          value={shell.quota ? shell.quota.monthUsed : "--"} unit="次"
          footer={t ? (t.remaining === 0 ? `${t.featureName}本期用完了` : `用得最紧：${t.featureName}还剩 ${t.remaining} 次`) : shell.quota?.planName}
        >
          {daily && daily.length >= 2 && <Sparkline values={cumulative(daily)} />}
        </StatCard>

        <StatCard
          icon={Bookmark} tone="amber" title="素材库" more={<Link href="/dashboard/library" className="hover:text-primary">全部 ›</Link>}
          value={shell.libraryCount ?? "--"} unit="条"
          footer={weekNew !== null ? `本周新收 ${weekNew} 条` : undefined}
        >
          <Link href="/dashboard/library" className="inline-flex h-[30px] w-fit items-center rounded-[9px] bg-primary/12 px-3.5 text-[12.5px] font-semibold text-primary hover:bg-primary/20">
            挑一条带去写 ›
          </Link>
        </StatCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        <TodoCard
          items={todos}
          right={
            <Link href="/dashboard/review" className="inline-flex h-[30px] items-center gap-1.5 rounded-[9px] border border-border bg-card/80 px-3 text-[12px] text-foreground hover:border-primary/40">
              <CheckCircle className="h-3.5 w-3.5" aria-hidden />导入文案审稿
            </Link>
          }
        />
        <LastWeekCard />
      </div>
    </div>
  );
}

/** 迷你折线画「本月累计」：每天的次数起伏太碎，累计线更看得出用得快不快 */
function cumulative(days: number[]) {
  let sum = 0;
  return days.map((d) => (sum += d));
}

/** 上周发的 N 条：最近 7 天发布的作品，录了数据的才算进合计；没录的单独说 */
function LastWeekCard() {
  const { published, loaded } = useShellStatus();
  const [since] = useState(() => Date.now() - 7 * DAY);
  const list = (published ?? []).filter((w) => w.published_at && Date.parse(w.published_at) >= since);
  const recorded = list.filter((w) => w.metrics);
  const sum = (k: "views" | "likes" | "follows") => recorded.reduce((n, w) => n + (Number(w.metrics?.[k]) || 0), 0);
  const best = [...recorded].sort((a, b) => (Number(b.metrics?.views) || 0) - (Number(a.metrics?.views) || 0))[0] ?? null;
  const fmt = (n: number) => (n >= 10000 ? { v: (n / 10000).toFixed(1), u: "万" } : { v: n.toLocaleString("zh-CN"), u: "" });
  const stats = [
    { label: "播放", ...fmt(sum("views")) },
    { label: "点赞", ...fmt(sum("likes")) },
    { label: "涨粉", ...fmt(sum("follows")) },
  ];
  return (
    <Card className="flex flex-col px-5 py-[18px]">
      <CardHeader title={`上周发的 ${list.length} 条`} right={<Link href="/dashboard/report" className="hover:text-primary">看月报 ›</Link>} />
      {!loaded ? (
        <div className="mt-4 h-16 animate-pulse rounded-xl bg-muted" />
      ) : list.length === 0 ? (
        <p className="mt-4 text-[12.5px] text-muted-foreground">最近 7 天没有发布的作品；发完在创作进度标「已发布」，这里会汇总数据</p>
      ) : (
        <>
          <div className="mb-3 mt-2.5 flex">
            {stats.map((s, i) => (
              <div key={s.label} className={i ? "flex-1 border-l border-border pl-3.5" : "flex-1 pr-3"}>
                <small className="block text-[12px] text-muted-foreground">{s.label}</small>
                <b className="text-[28px] font-bold tracking-tight tabular-nums text-foreground">
                  {recorded.length ? s.v : "未录"}
                  {recorded.length > 0 && s.u && <span className="ml-0.5 text-[13px] font-medium text-muted-foreground">{s.u}</span>}
                </b>
              </div>
            ))}
          </div>
          {best && (
            <div className="flex items-center gap-3 rounded-[14px] border border-border bg-foreground/[0.03] p-3">
              <span aria-hidden className="flex h-[58px] w-[46px] shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-br from-pink-300 via-violet-500 to-indigo-700 text-white"><Play className="h-4 w-4" /></span>
              <div className="min-w-0">
                <div className="text-[11px] text-muted-foreground">表现最好的一条</div>
                <div className="truncate text-[13px] font-semibold text-foreground">《{best.title}》</div>
                <div className="text-[11.5px] text-muted-foreground">播放 {Number(best.metrics?.views || 0).toLocaleString("zh-CN")} · 点赞 {Number(best.metrics?.likes || 0).toLocaleString("zh-CN")}</div>
              </div>
            </div>
          )}
          <div className="mt-auto pt-3 text-[11.5px] text-muted-foreground">
            {list.length > recorded.length ? `${list.length} 条里 ${list.length - recorded.length} 条未录，合计只算录了的；录得越全，选题越准` : "数字来自你录的数据"}
          </div>
        </>
      )}
    </Card>
  );
}
