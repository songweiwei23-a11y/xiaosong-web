"use client";

import Link from "next/link";
import { CheckCircle, ChevronRight, CalendarDays, Circle, ListChecks } from "lucide-react";
import { plannedThisWeek, planLabel } from "@/lib/publish-plan";
import { nextStage, workStageUrl } from "@/lib/resume";
import { CREATION_FLOW } from "@/lib/creation-chain";
import type { Work } from "@/lib/works";

/**
 * 首页大横幅（2026-11-22 方案一「紫幕舞台」）。
 *
 * 照参考图的骨架：左边今天的日期、三个大数字、三个进度胶囊、主按钮；右边一块「手机」样式的卡片，
 * 放正在做的那条作品走到哪一步。所有数字都来自首页已经取回来的数据，这里不另发请求。
 *
 * 参考图里是「离开播还有 06:48:12」的倒计时。我们的计划发布日只精确到「哪一天」
 * （lib/publish-plan 存的是当天中午），倒计时到时分秒是编出来的精度，
 * 所以大数字改成三个真实的数：本周要发、待拍摄、在做。
 */

function pad(n: number) {
  return String(Math.max(0, n)).padStart(2, "0");
}

function todayLabel(now = new Date()) {
  const weekday = ["日", "一", "二", "三", "四", "五", "六"][now.getDay()];
  return `${now.getMonth() + 1} 月 ${now.getDate()} 日 · 周${weekday}`;
}

/** 胶囊里的小圆环：done/total，做完是实心勾，一点没做是虚线圈 */
function Ring({ done, total }: { done: number; total: number }) {
  if (total > 0 && done >= total) {
    return (
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
        <circle cx="16" cy="16" r="14" fill="#34D399" />
        <path d="m10 16.5 4 4 8-8" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (done <= 0) {
    return (
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
        <circle cx="16" cy="16" r="13" fill="none" stroke="rgb(255 255 255 / 0.55)" strokeWidth="2.4" strokeDasharray="3 4" />
      </svg>
    );
  }
  const c = 2 * Math.PI * 13;
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="13" fill="none" stroke="rgb(255 255 255 / 0.25)" strokeWidth="3" />
      <circle
        cx="16" cy="16" r="13" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"
        strokeDasharray={`${(done / total) * c} ${c}`} transform="rotate(-90 16 16)"
      />
    </svg>
  );
}

export interface HomeHeroProps {
  greeting: string;
  loading: boolean;
  profileName: string | null;
  /** 还没做完的作品（首页取的那几条） */
  works: Work[];
  toShoot: { count: number; first: string | null };
  /** 在做的作品总数（数据库计数；首页列表只取了前几条，不能拿列表长度当总数） */
  activeCount: number | null;
  setup: { done: number; total: number };
  quota: { monthUsed: number; tightest: { featureName: string; remaining: number; total: number } | null } | null;
  /** 右上角：档案快捷切换 */
  profileSwitch?: React.ReactNode;
}

export function HomeHero({ greeting, loading, profileName, works, toShoot, activeCount, setup, quota, profileSwitch }: HomeHeroProps) {
  const planned = plannedThisWeek(works);
  const next = planned[0] ?? null;
  const current = works[0] ?? null;
  const currentNext = current ? nextStage(current.stages) : null;
  const digits = [
    { n: planned.length, label: "本周要发" },
    { n: toShoot.count, label: "待拍摄" },
    { n: activeCount ?? works.length, label: "在做" },
  ];

  return (
    <section className="hero-surface mb-5 rounded-[26px] p-5 sm:p-7" aria-label="今天">
      <div className="flex gap-6">
        {/* 左：今天 */}
        <div className="relative z-[1] flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-[24px] font-bold tracking-wide">{greeting}</h1>
            <span className="text-[13px] text-white/80" suppressHydrationWarning>{todayLabel()}</span>
            {profileName && <span className="hero-glass rounded-full px-2.5 py-0.5 text-[11.5px]">{profileName}</span>}
            <span className="ml-auto">{profileSwitch}</span>
          </div>

          <p className="mt-4 flex items-center gap-2 text-[13px] text-white/90">
            <span aria-hidden className="h-[7px] w-[7px] shrink-0 rounded-full bg-pink-300 shadow-[0_0_0_4px_rgb(249_168_212_/_0.25)]" />
            {loading
              ? "正在看这周的安排…"
              : next
                ? <>下一条《{next.title}》计划{planLabel(next.planned_at!)}发</>
                : works.length > 0
                  ? "还没给作品排发布日，去创作进度排一下，这里会提醒你"
                  : "这周还没有在做的内容，从定方向或定选题开始"}
          </p>

          {/* 三个大数字：参考图的倒计时位置，换成真实的数 */}
          <div className="mt-2 flex items-start gap-3 sm:gap-4">
            {digits.map((d, i) => (
              <div key={d.label} className="flex items-start gap-3 sm:gap-4">
                {i > 0 && <span aria-hidden className="text-[44px] font-light leading-[1.15] text-white/40 sm:text-[54px]">:</span>}
                <div className="flex flex-col items-center">
                  <span className={`text-[52px] font-bold leading-none tracking-tight tabular-nums sm:text-[68px] ${i === 2 ? "text-white/60" : ""}`}>
                    {loading ? "--" : pad(d.n)}
                  </span>
                  <span className="mt-1.5 text-[11.5px] text-white/75">{d.label}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap gap-2.5">
            <Link href="/onboarding" className="hero-glass flex h-12 items-center gap-2.5 rounded-[14px] pl-2 pr-4">
              <Ring done={setup.done} total={setup.total} />
              <span><span className="block text-[11px] leading-tight text-white/75">账号地基</span><span className="block text-[13.5px] font-semibold">{setup.done} / {setup.total} 步</span></span>
            </Link>
            <Link href="/dashboard/works" className="hero-glass flex h-12 items-center gap-2.5 rounded-[14px] pl-2 pr-4">
              <Ring done={current ? current.stages.filter((s) => s.done).length : 0} total={current ? current.stages.length : 5} />
              <span><span className="block text-[11px] leading-tight text-white/75">正在做的这条</span><span className="block text-[13.5px] font-semibold">{current ? `${current.stages.filter((s) => s.done).length} / ${current.stages.length} 环节` : "还没开始"}</span></span>
            </Link>
            {quota?.tightest && (
              <Link href="/dashboard/membership" className="hero-glass flex h-12 items-center gap-2.5 rounded-[14px] pl-2 pr-4">
                <Ring done={quota.tightest.remaining} total={quota.tightest.total} />
                <span><span className="block text-[11px] leading-tight text-white/75">{quota.tightest.featureName}</span><span className="block text-[13.5px] font-semibold">{quota.tightest.remaining === 0 ? "额度已用完" : `还剩 ${quota.tightest.remaining} 次`}</span></span>
              </Link>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            {current && currentNext ? (
              <Link href={workStageUrl(current.id, currentNext)} className="hero-btn flex h-10 items-center gap-1.5 rounded-xl px-4 text-[13.5px]">
                接着做{currentNext}<ChevronRight className="h-4 w-4" aria-hidden />
              </Link>
            ) : (
              <Link href="/dashboard/direction" className="hero-btn flex h-10 items-center gap-1.5 rounded-xl px-4 text-[13.5px]">
                开始一条新内容<ChevronRight className="h-4 w-4" aria-hidden />
              </Link>
            )}
            {/* 「今天拍什么」「导入文案审稿」在横幅下面的三张快捷卡里（首屏三件事），这里不重复 */}
            <Link href="/dashboard/works" className="hero-glass flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-[13px]">
              <ListChecks className="h-4 w-4" aria-hidden />看创作进度
            </Link>
            {quota && <span className="text-[12px] text-white/75">本月已用 {quota.monthUsed} 次</span>}
          </div>
        </div>

        {/* 右：「手机」卡片，放正在做的这条走到哪了。窄屏收起，左边的信息已经够用 */}
        <div className="relative hidden w-[340px] shrink-0 lg:block">
          <div className="absolute right-6 top-0 w-[214px] rounded-[30px] bg-[#0E0C1C] p-[7px] shadow-[0_30px_50px_-20px_rgb(0_0_0_/_0.55),0_0_0_1px_rgb(255_255_255_/_0.18)]">
            <div className="flex min-h-[300px] flex-col gap-2.5 rounded-[24px] bg-gradient-to-b from-[#2B2457] to-[#17132F] px-4 pb-4 pt-2.5">
              <div aria-hidden className="mx-auto mb-1 h-[16px] w-[64px] rounded-full bg-[#0E0C1C]" />
              <div className="text-[10.5px] text-white/70">{current ? "正在做" : "从这里开始"}</div>
              {current ? (
                <>
                  <div className="line-clamp-3 text-[14px] font-semibold leading-snug">{current.title}</div>
                  <ul className="mt-1 space-y-1.5">
                    {current.stages.map((s) => {
                      const isNext = s.name === currentNext;
                      return (
                        <li key={s.name} className={`flex items-center gap-2 rounded-lg px-2 py-1 text-[12px] ${isNext ? "bg-white/[0.12] font-semibold" : s.done ? "text-white/85" : "text-white/50"}`}>
                          {s.done ? <CheckCircle className="h-3.5 w-3.5 text-emerald-300" aria-hidden /> : <Circle className="h-3.5 w-3.5" aria-hidden />}
                          {s.name}
                          {isNext && <span className="ml-auto text-[10.5px] text-pink-200">下一步</span>}
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <ul className="space-y-1.5">
                  {CREATION_FLOW.map((s) => (
                    <li key={s.href}>
                      <Link href={s.href} className="flex items-center gap-2 rounded-lg px-2 py-1 text-[12px] text-white/85 hover:bg-white/10">
                        <span className="flex h-4 w-4 items-center justify-center rounded bg-white/15 text-[10px] tabular-nums">{s.step}</span>{s.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          {/* 两张漂浮的小卡：地基和本周 */}
          <div className="hero-glass absolute left-0 top-24 w-[118px] rounded-2xl px-3 py-2.5 shadow-[0_14px_30px_-14px_rgb(0_0_0_/_0.4)]">
            <div className="text-[10.5px] text-white/75">账号地基</div>
            <div className="text-[15px] font-bold">{setup.done} / {setup.total} 步</div>
            <div className="mt-0.5 text-[10.5px] text-white/75">{setup.done >= setup.total ? "已经打好" : "做完生成更准"}</div>
          </div>
          <div className="hero-glass absolute bottom-0 right-0 flex items-center gap-2 rounded-2xl px-3 py-2 text-[12px] shadow-[0_14px_30px_-14px_rgb(0_0_0_/_0.4)]">
            <CalendarDays className="h-4 w-4" aria-hidden />本周要发 {planned.length} 条
          </div>
        </div>
      </div>
    </section>
  );
}
