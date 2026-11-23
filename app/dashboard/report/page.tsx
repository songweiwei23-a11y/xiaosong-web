"use client";

import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/workspace/PageHeader";
import { listAllWorks, type Work } from "@/lib/works";
import { buildMonthlyReport, monthLabel, monthOf, previousMonth } from "@/lib/monthly-report";
import { getActiveProfileId, onActiveProfileChange } from "@/lib/active-profile";
import Link from "next/link";
import { CONTENT_ROLE_LIST } from "@/lib/content-roles";
import { reviewMonthLabel, type MonthlyReview } from "@/lib/monthly-review";
import { throwApiError } from "@/lib/api-error";


/**
 * 月报（体检 F3）：一个月做了什么、效果怎样、下个月计划。可以打印，或者「存为 PDF」发给客户。
 * 数字都从作品和它录的数据里算出来，没有模型参与。打印时隐藏侧栏和按钮。
 */
export default function ReportPage() {
  const [works, setWorks] = useState<Work[] | null>(null);
  const [error, setError] = useState("");
  const months = useMemo(() => {
    const list: string[] = [];
    let m = previousMonth();
    for (let i = 0; i < 12; i++) {
      list.push(m);
      const [y, mo] = m.split("-").map(Number);
      m = new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7);
    }
    return list;
  }, []);
  const [month, setMonth] = useState(months[0]);

  // 切换档案时重新统计：旧档案的作品不能留在报告里（体检 F02）
  const [loadKey, setLoadKey] = useState(0);
  useEffect(() => onActiveProfileChange(() => setLoadKey((k) => k + 1)), []);

  // 把作品全部取完再算。取不到就只显示错误，不生成「发布 0 条」之类的报告（体检 F01、F02）
  useEffect(() => {
    let off = false;
    setWorks(null);
    setError("");
    listAllWorks()
      .then((w) => { if (!off) setWorks(w); })
      .catch((e: Error) => { if (!off) setError(e.message || "作品没取到，请刷新重试"); });
    return () => { off = true; };
  }, [loadKey]);

  const report = works ? buildMonthlyReport(works, month) : null;

  // 那个月的复盘（第三步：月报和复盘合成一页）：先在当前卡和最近 6 版里找，找不到再去永久存档里找全文
  const [reviewOf, setReviewOf] = useState<{ month: string; review: MonthlyReview | null; archived: string } | null>(null);
  const [reviewError, setReviewError] = useState("");
  const [reviewAttempt, setReviewAttempt] = useState(0);
  useEffect(() => {
    const pid = getActiveProfileId();
    let off = false;
    setReviewOf(null);
    setReviewError("");
    if (!pid) return;
    (async () => {
      const readReview = async (query: string) => {
        const response = await fetch(`/api/monthly-review?profileId=${encodeURIComponent(pid)}&${query}`, { cache: "no-store" });
        if (!response.ok) await throwApiError(response, "复盘读取失败");
        return response.json();
      };
      const d = await readReview(`month=${month}`);
      const all = [d?.review, ...(d?.history ?? [])].filter(Boolean) as MonthlyReview[];
      const hit = all.filter((r) => r.month === month).sort((a, b) => b.generatedAt.localeCompare(a.generatedAt))[0] ?? null;
      let archived = "";
      if (!hit) {
        const a = await readReview("archive=review");
        archived = ((a?.items ?? []) as { month?: string | null; result: string }[]).find((x) => x.month === month)?.result ?? "";
      }
      if (!off) setReviewOf({ month, review: hit, archived });
    })().catch(() => { if (!off) setReviewError("暂时读不到这个月的复盘，请重试。"); });
    return () => { off = true; };
  }, [month, loadKey, reviewAttempt]);
  const rv = reviewOf?.month === month ? reviewOf : null;

  // 环比：上个月同一套口径算一遍（作品已经全部读回来，不另发请求）
  const prev = works ? buildMonthlyReport(works, monthBefore(month)) : null;
  // 每条播放柱状图：这个月发布的作品，录了播放的画实柱，没录的画虚线框
  const bars = works
    ? works
        .filter((w) => monthOf(w.published_at) === month)
        .sort((a, b) => String(a.published_at).localeCompare(String(b.published_at)))
        .map((w) => ({ id: w.id, title: w.title, views: typeof w.metrics?.views === "number" ? w.metrics.views : null }))
    : [];
  const maxViews = Math.max(1, ...bars.map((b) => b.views ?? 0));
  const bestViews = bars.reduce<typeof bars[number] | null>((best, b) => (b.views !== null && (!best || (best.views ?? 0) < b.views) ? b : best), null);

  // 2026-11-23 界面还原阶段 7（设计稿 PageReport）：横幅里选月份和打印；四张数据卡带环比；柱状图 + 最好一条；复盘两列 + 下个月
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:py-7">
      <style>{`@media print { aside, .no-print { display: none !important; } body { background: #fff !important; } }`}</style>

      <div className="no-print">
        <PageHeader
          title="月报"
          subtitle="一个月做了什么、效果怎样、复盘出来什么起作用、下个月怎么调。可以打印，或者存为 PDF 发给客户。"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="选择月份"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="hero-glass h-9 rounded-[11px] px-3 text-[13px] [&>option]:text-foreground"
              >
                {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
              </select>
              <button type="button" onClick={() => window.print()} disabled={!report} className="hero-btn inline-flex h-9 items-center rounded-[11px] px-4 text-[13px] disabled:opacity-50">
                打印 / 存为 PDF 发客户
              </button>
            </div>
          }
        />
      </div>

      {error && <p className="text-[13px] text-destructive">{error}</p>}
      {!report && !error && <p className="text-[13px] text-muted-foreground">正在汇总…</p>}

      {report && (
        <article className="space-y-4 print:space-y-3">
          <div className="hidden print:block">
            <h2 className="text-[20px] font-semibold">{report.label} 内容报告</h2>
          </div>
          <p className="text-[12px] text-muted-foreground">{report.label} · 统计依据：当前档案的 {works?.length ?? 0} 条作品（已全部读取）</p>

          {/* 四张数据卡：和上个月比（上个月也是 0 或没录时不写环比） */}
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: "拍摄完成", value: `${report.shot}`, unit: "条", delta: prev ? report.shot - prev.shot : null },
              { label: "发布", value: `${report.published}`, unit: report.nextMonthPlan.length ? `条 · 下月计划 ${report.nextMonthPlan.length}` : "条", delta: prev ? report.published - prev.published : null },
              { label: "合计播放", value: report.totalViews === null ? "未录" : report.totalViews.toLocaleString("zh-CN"), unit: report.totalViews === null ? "" : "次", delta: prev && report.totalViews !== null && prev.totalViews !== null ? report.totalViews - prev.totalViews : null },
              { label: "完播中位数", value: report.medianCompletion === null ? "未录" : `${report.medianCompletion}`, unit: report.medianCompletion === null ? "" : "%", delta: prev && report.medianCompletion !== null && prev.medianCompletion !== null ? report.medianCompletion - prev.medianCompletion : null, pct: true },
            ].map((c) => (
              <div key={c.label} className="glass-panel rounded-[20px] px-4 py-3.5 print:rounded-none print:border print:shadow-none">
                <dt className="text-[12px] text-muted-foreground">{c.label}</dt>
                <dd className="mt-1 flex items-baseline gap-1">
                  <b className="text-[26px] font-bold tabular-nums text-foreground">{c.value}</b>
                  {c.unit && <span className="text-[12px] text-muted-foreground">{c.unit}</span>}
                </dd>
                {c.delta !== null && c.delta !== 0 && (
                  <dd className={`mt-0.5 text-[11.5px] ${c.delta > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                    比上月 {c.delta > 0 ? "+" : ""}{c.delta.toLocaleString("zh-CN")}{c.pct ? " 个百分点" : ""}
                  </dd>
                )}
              </div>
            ))}
          </dl>

          <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
            {/* 每条播放：最高一条粉紫渐变，没录的虚线框 */}
            <section className="glass-panel rounded-[20px] px-5 py-4 print:rounded-none print:border print:shadow-none">
              <h3 className="text-[14px] font-semibold text-foreground">每条播放</h3>
              {bars.length === 0 ? (
                <p className="mt-3 text-[12.5px] text-muted-foreground">这个月没有发布的作品</p>
              ) : (
                <div className="mt-4 flex h-[150px] items-end gap-2" role="img" aria-label={`这个月发布的 ${bars.length} 条作品的播放`}>
                  {bars.map((b) => (
                    <div key={b.id} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`《${b.title}》${b.views === null ? "：播放未录" : `：${b.views.toLocaleString("zh-CN")} 次`}`}>
                      <span className="text-[10.5px] tabular-nums text-muted-foreground">{b.views === null ? "未录" : b.views >= 10000 ? `${(b.views / 10000).toFixed(1)}万` : b.views}</span>
                      {b.views === null ? (
                        <span className="h-[30px] w-full max-w-[34px] rounded-[7px] border border-dashed border-border" />
                      ) : (
                        <span
                          className={`w-full max-w-[34px] rounded-[7px] ${b === bestViews ? "bg-gradient-to-t from-violet-600 to-pink-400" : "bg-primary/35"}`}
                          style={{ height: `${Math.max(6, (b.views / maxViews) * 120)}px` }}
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="glass-panel rounded-[20px] px-5 py-4 print:rounded-none print:border print:shadow-none">
              <h3 className="text-[14px] font-semibold text-foreground">表现最好的一条</h3>
              {report.best ? (
                <div className="mt-3 flex items-center gap-3">
                  <span aria-hidden className="h-[58px] w-[46px] shrink-0 rounded-[10px] bg-gradient-to-br from-pink-300 via-violet-500 to-indigo-700 print:hidden" />
                  <div className="min-w-0">
                    <div className="truncate text-[13.5px] font-semibold text-foreground">《{report.best.title}》</div>
                    <div className="text-[12px] text-muted-foreground">完播 {report.best.completion}%（按完播排，不含投流的）</div>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-[12.5px] text-muted-foreground">这个月还没有录完播数据的作品</p>
              )}
              <ul className="mt-3 list-disc space-y-1 pl-5 text-[12.5px] leading-relaxed text-muted-foreground">
                {report.lines.map((l) => <li key={l}>{l}</li>)}
              </ul>
            </section>
          </div>

          {/* 这个月的复盘和下月策略（月度复盘，lib/monthly-review） */}
          {!rv && !reviewError && <p className="text-[13px] text-muted-foreground">正在读这个月的复盘…</p>}
          {rv?.review && (() => {
            const r = rv.review!;
            const s = r.strategy;
            return (
              <div className="grid gap-4 lg:grid-cols-2">
                <section className="glass-panel rounded-[20px] px-5 py-4 print:rounded-none print:border print:shadow-none">
                  <h3 className="text-[14px] font-semibold text-foreground">复盘</h3>
                  {r.summary && <p className="mt-1.5 text-[13px] leading-relaxed text-foreground">{r.summary}</p>}
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-[12px] bg-emerald-500/10 px-3 py-2.5">
                      <div className="mb-1 text-[12px] font-semibold text-emerald-700 dark:text-emerald-300">起作用</div>
                      {r.worked.length ? <ul className="space-y-1 text-[12.5px] leading-relaxed text-foreground">{r.worked.map((x) => <li key={x}>· {x}</li>)}</ul> : <p className="text-[12px] text-muted-foreground">暂无</p>}
                    </div>
                    <div className="rounded-[12px] bg-amber-500/10 px-3 py-2.5">
                      <div className="mb-1 text-[12px] font-semibold text-amber-700 dark:text-amber-300">要调整</div>
                      {r.notWorked.length ? <ul className="space-y-1 text-[12.5px] leading-relaxed text-foreground">{r.notWorked.map((x) => <li key={x}>· {x}</li>)}</ul> : <p className="text-[12px] text-muted-foreground">暂无</p>}
                    </div>
                  </div>
                  {r.experimentResults.length > 0 && <ul className="mt-3 space-y-1 text-[12.5px] text-muted-foreground">{r.experimentResults.map((e) => <li key={e.name}>上月试验「{e.name}」：{e.result}{e.evidence ? `（${e.evidence}）` : ""}</li>)}</ul>}
                  {!!r.inferred?.length && <p className="mt-2 text-[12px] text-muted-foreground">没记目的的作品（推测）：{r.inferred.map((x) => `《${x.title}》${x.purpose}`).join("、")}</p>}
                  <p className="mt-2 text-[11.5px] text-muted-foreground">{reviewMonthLabel(r.month)}复盘，{r.generatedAt.slice(0, 10)}{r.source === "auto" ? " 自动" : " 手动"}{r.edited ? "，编导改过" : ""}</p>
                </section>
                <section className="glass-panel rounded-[20px] px-5 py-4 print:rounded-none print:border print:shadow-none">
                  <h3 className="text-[14px] font-semibold text-foreground">下个月</h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-foreground">最该抓：{s.focus}</p>
                  {s.mix ? (
                    <>
                      <div className="mt-3 flex h-3 overflow-hidden rounded-full" aria-hidden>
                        {CONTENT_ROLE_LIST.map((x) => <i key={x} style={{ width: `${s.mix![x]}%`, background: ROLE_BAR[x] }} />)}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
                        {CONTENT_ROLE_LIST.map((x) => <span key={x} className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: ROLE_BAR[x] }} />{x} {s.mix![x]}%</span>)}
                      </div>
                      {s.mixReason && <p className="mt-1.5 text-[12px] text-muted-foreground">{s.mixReason}</p>}
                    </>
                  ) : (
                    <p className="mt-1.5 text-[12.5px] text-muted-foreground">配比暂不调整</p>
                  )}
                  <div className="mt-3 space-y-1 text-[12.5px] leading-relaxed text-muted-foreground">
                    {s.doMore.length > 0 && <p>多做：{s.doMore.join("；")}</p>}
                    {s.doLess.length > 0 && <p>少做：{s.doLess.join("；")}</p>}
                    {s.experiments.length > 0 && <p>试验：{s.experiments.map((e) => `${e.name}（${e.how}；成没成看：${e.success}）`).join("；")}</p>}
                  </div>
                </section>
              </div>
            );
          })()}
          {rv && !rv.review && rv.archived && <div className="glass-panel whitespace-pre-wrap rounded-[20px] px-5 py-4 text-[13px] leading-relaxed text-muted-foreground">{rv.archived.replace(/\*\*/g, "")}</div>}
          {reviewError && <p role="alert" className="text-sm text-amber-700 dark:text-amber-300">
            {reviewError} <button type="button" className="underline" onClick={() => setReviewAttempt(n => n + 1)}>重试读取</button>
          </p>}
          {rv && !reviewError && !rv.review && !rv.archived && (
            <p className="text-[13px] text-muted-foreground no-print">这个月还没复盘。<Link href="/dashboard/works" className="text-primary underline">去创作进度复盘</Link>（每月 1 号也会自动复盘上个月）</p>
          )}

          <section className="glass-panel rounded-[20px] px-5 py-4 print:rounded-none print:border print:shadow-none">
            <h3 className="text-[14px] font-semibold text-foreground">下个月计划</h3>
            {report.nextMonthPlan.length ? (
              <ul className="mt-2 space-y-1.5 text-[13px] text-muted-foreground">
                {report.nextMonthPlan.map((p) => <li key={p.title + p.planned_at}>· {p.title}</li>)}
              </ul>
            ) : (
              <p className="mt-2 text-[13px] text-muted-foreground">还没有定下来的计划。可以先去「内容规划」排一下下个月的条数。</p>
            )}
          </section>

          {/* 底部口径说明 */}
          <p className="border-t border-border/60 pt-3 text-[11.5px] leading-relaxed text-muted-foreground">
            数字部分由开物根据作品记录和录入的数据算出；复盘部分是月度复盘的结论（模型写的，依据见创作进度里的复盘全文）。数据没录的地方，报告里写的是「未录」，不是 0。
          </p>
        </article>
      )}
    </div>
  )
}

/** 'YYYY-MM' 的上一个月（环比用） */
function monthBefore(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}

/** 下个月配比条的颜色（和内容规划的配比条同一套） */
const ROLE_BAR: Record<string, string> = { 流量型: "#7C3AED", 人设型: "#0EA5E9", 变现型: "#F472B6" };
