"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Camera, CheckCircle, ChevronRight, Circle, MessagesSquare } from "lucide-react";
import { plannedThisWeek, planLabel, startOfDay } from "@/lib/publish-plan";
import { fetchWork, nextStage, workStageUrl } from "@/lib/resume";
import { buildProductionPack } from "@/lib/production-pack";
import { mergeCreationSettings } from "@/lib/creation-settings";
import { CREATION_FLOW } from "@/lib/creation-chain";
import { useGuide } from "@/hooks/useGuide";
import { useShellStatus } from "@/components/shell/shellStatus";
import type { Work } from "@/lib/works";

/**
 * 首页大横幅（方案一「紫幕舞台」，2026-11-22 首版，11-23 阶段 3 按设计稿补齐）。
 *
 * 左：今天 + 阶段胶囊、下一条和上一条、三个大数字、正在做这条的三个环节胶囊、三个按钮。
 * 右：手机样机里放这条作品的口播提词（取最新脚本的口播正文），旁边漂着爆款元素、地基、本周已发。
 *
 * 参考图里是「离开播还有 06:48:12」的倒计时。我们的计划发布日只精确到哪一天，
 * 倒计时到时分秒是编出来的精度，所以大数字是三个真实的数：本周要发、待拍摄、在做（已批准偏差）。
 */

const DAY = 86_400_000;

function pad(n: number) {
  return String(Math.max(0, n)).padStart(2, "0");
}

function todayLabel(now = new Date()) {
  const weekday = ["日", "一", "二", "三", "四", "五", "六"][now.getDay()];
  return `${now.getMonth() + 1} 月 ${now.getDate()} 日 · 周${weekday}`;
}

/** 本周一 0 点（北京时间） */
function weekStart(now = Date.now()) {
  const today = startOfDay(now);
  const dow = new Date(today + 8 * 3600_000).getUTCDay(); // 0 = 周日
  return today - ((dow + 6) % 7) * DAY;
}

/** 环节胶囊的小圈：做完实心勾，没做虚线圈 */
function Ring({ done }: { done: boolean }) {
  return done ? (
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="14" fill="#34D399" />
      <path d="m10 16.5 4 4 8-8" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="13" fill="none" stroke="rgb(255 255 255 / 0.55)" strokeWidth="2.4" strokeDasharray="3 4" />
    </svg>
  );
}

/** 口播正文切成短句给提词器用 */
function speechLines(spoken: string): string[] {
  return spoken
    .replace(/\r/g, "")
    .split(/(?<=[。！？!?])|\n+/)
    .map((s) => s.replace(/^[\s#>*\-—]+/, "").trim())
    .filter((s) => s.length >= 4)
    .slice(0, 4);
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
  /** 右上角：档案快捷切换 */
  profileSwitch?: React.ReactNode;
}

export function HomeHero({ greeting, loading, profileName, works, toShoot, activeCount, setup, profileSwitch }: HomeHeroProps) {
  const { guide } = useGuide();
  const { published } = useShellStatus();
  const planned = plannedThisWeek(works);
  const next = planned[0] ?? null;
  const current = works[0] ?? null;
  const currentNext = current ? nextStage(current.stages) : null;

  // 上一条已发的；本周（周一起）发了几条
  const pub = [...(published ?? [])].filter((w) => w.published_at).sort((a, b) => Date.parse(b.published_at!) - Date.parse(a.published_at!));
  const last = pub[0] ?? null;
  const ws = weekStart();
  const publishedThisWeek = pub.filter((w) => Date.parse(w.published_at!) >= ws).length;

  // 正在做的这条：取详情，拿口播正文和爆款元素（取不到就退回环节列表、不显示元素）
  const [detail, setDetail] = useState<{ id: string; lines: string[]; elements: string[] } | null>(null);
  const currentId = current?.id ?? null;
  useEffect(() => {
    if (!currentId) return;
    let off = false;
    fetchWork(currentId).then((w) => {
      if (off || !w) return;
      const pack = buildProductionPack(w);
      const brief = w.creation_brief && typeof w.creation_brief === "object" ? (w.creation_brief as { settings?: unknown }) : {};
      const elements = mergeCreationSettings(brief.settings).elements ?? [];
      setDetail({ id: w.id, lines: speechLines(pack.spoken || ""), elements: elements.slice(0, 3) });
    }).catch(() => {});
    return () => { off = true; };
  }, [currentId]);
  const info = detail && detail.id === currentId ? detail : null;

  const stageDone = (name: string) => !!current?.stages.find((s) => s.name === name)?.done;
  const capsules = current
    ? [
        { label: "选题", value: "定好了", done: true },
        { label: "口播脚本", value: stageDone("脚本生成") ? "写好了" : "还没写", done: stageDone("脚本生成") },
        { label: "分镜", value: stageDone("分镜脚本") ? "做好了" : "还没做", done: stageDone("分镜脚本") },
      ]
    : null;

  const digits = [
    { n: planned.length, label: "本周要发" },
    { n: toShoot.count, label: "待拍摄" },
    { n: activeCount ?? works.length, label: "在做" },
  ];

  return (
    <section className="hero-surface relative z-[2] mb-4 rounded-[24px] p-5 !overflow-visible sm:px-[30px] sm:py-6" aria-label="今天">
      <div className="flex gap-6">
        {/* 左：今天 */}
        <div className="relative z-[1] flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-[24px] font-bold tracking-wide">{greeting}</h1>
            <span className="text-[13px] text-white/80" suppressHydrationWarning>{todayLabel()}</span>
            {guide?.stageLabel && <span className="hero-glass rounded-full px-2.5 py-1 text-[11.5px]">{guide.stageLabel}</span>}
            {profileName && <span className="hidden text-[12px] text-white/75 sm:inline">{profileName}</span>}
            <span className="ml-auto">{profileSwitch}</span>
          </div>

          <p className="mt-3 flex items-start gap-2 text-[13px] text-white/90">
            <span aria-hidden className="mt-[6px] h-[7px] w-[7px] shrink-0 rounded-full bg-pink-300 shadow-[0_0_0_4px_rgb(249_168_212_/_0.25)]" />
            <span>
              {loading
                ? "正在看这周的安排…"
                : next
                  ? <>下一条《{next.title}》计划{planLabel(next.planned_at!)}发</>
                  : works.length > 0
                    ? "还没给作品排发布日，去创作进度排一下，这里会提醒你"
                    : "这周还没有在做的内容，从定方向或定选题开始"}
              {last && <span className="text-white/70" suppressHydrationWarning>；上一条《{last.title}》{planLabel(last.published_at!)}已发</span>}
            </span>
          </p>

          {/* 三个大数字：参考图的倒计时位置，换成真实的数 */}
          <div className="mt-1 flex items-start gap-3 sm:gap-3.5">
            {digits.map((d, i) => (
              <div key={d.label} className="flex items-start gap-3 sm:gap-3.5">
                {i > 0 && <span aria-hidden className="text-[44px] font-light leading-[1.15] text-white/45 sm:text-[52px]">:</span>}
                <div className="flex flex-col items-center">
                  <span className={`text-[52px] font-bold leading-none tracking-tight tabular-nums sm:text-[72px] ${i === 2 ? "text-white/55" : ""}`}>
                    {loading ? "--" : pad(d.n)}
                  </span>
                  <span className="mt-1.5 text-[11.5px] text-white/75">{d.label}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3.5 flex flex-wrap gap-2.5">
            {capsules ? (
              capsules.map((c) => (
                <span key={c.label} className="hero-glass flex h-12 items-center gap-2.5 rounded-[14px] pl-2 pr-4">
                  <Ring done={c.done} />
                  <span><span className="block text-[11px] leading-tight text-white/75">{c.label}</span><span className="block text-[13.5px] font-semibold">{c.value}</span></span>
                </span>
              ))
            ) : (
              <Link href="/onboarding" className="hero-glass flex h-12 items-center gap-2.5 rounded-[14px] pl-2 pr-4">
                <Ring done={setup.total > 0 && setup.done >= setup.total} />
                <span><span className="block text-[11px] leading-tight text-white/75">账号地基</span><span className="block text-[13.5px] font-semibold">{setup.done} / {setup.total} 步</span></span>
              </Link>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            {current && currentNext ? (
              <Link href={workStageUrl(current.id, currentNext)} className="hero-btn flex h-10 items-center gap-1.5 rounded-xl px-[18px] text-[13.5px]">
                接着做{currentNext.replace(/脚本$/, "")}<ChevronRight className="h-4 w-4" aria-hidden />
              </Link>
            ) : (
              <Link href="/dashboard/direction" className="hero-btn flex h-10 items-center gap-1.5 rounded-xl px-[18px] text-[13.5px]">
                开始一条新内容<ChevronRight className="h-4 w-4" aria-hidden />
              </Link>
            )}
            <Link href={toShoot.count > 0 ? "/dashboard/works?group=toShoot" : "/dashboard/topic"} className="hero-glass flex h-10 items-center gap-1.5 rounded-xl px-4 text-[13.5px]">
              <Camera className="h-4 w-4" aria-hidden />今天拍什么
            </Link>
            <Link href="/dashboard/free-chat" className="hero-glass flex h-10 items-center gap-1.5 rounded-xl px-4 text-[13.5px]">
              <MessagesSquare className="h-4 w-4" aria-hidden />问开物
            </Link>
          </div>
        </div>

        {/*
          右：手机样机。窄屏收起，左边的信息已经够用。
          手机故意从横幅底边"探出去"被切掉：裁切只放在这一列（伸到横幅边缘再 overflow-hidden），
          整块横幅不裁——否则左上角「切换档案」的下拉列表档案一多就被横幅底边切掉
        */}
        <div className="relative -my-6 -mr-[30px] hidden w-[470px] shrink-0 overflow-hidden rounded-r-[24px] xl:block">
        <div className="absolute inset-y-6 left-0 w-[440px]">
          <div className="absolute right-[104px] top-1.5 h-[330px] w-[196px] rounded-[32px] bg-[#0E0C1C] p-[7px] shadow-[0_30px_50px_-20px_rgb(0_0_0_/_0.55),0_0_0_1px_rgb(255_255_255_/_0.18)]">
            <div className="flex h-full flex-col gap-2 rounded-[26px] bg-gradient-to-b from-[#2B2457] to-[#17132F] px-[13px] pb-3.5 pt-2">
              <div aria-hidden className="mx-auto mb-1 h-4 w-16 rounded-full bg-[#0E0C1C]" />
              {info && info.lines.length > 0 ? (
                <>
                  <div className="flex justify-between text-[10.5px] text-white/75"><span>口播稿 · 提词</span></div>
                  {info.lines.map((l, i) => (
                    <div key={i} className={i === 1 ? "-mx-1 rounded-lg bg-white/10 px-2 py-1.5 text-[13.5px] font-semibold leading-snug" : "text-[11.5px] leading-relaxed text-white/45"}>
                      {l}
                    </div>
                  ))}
                  {current && <div className="mt-auto truncate text-center text-[11px] text-white/80">《{current.title}》{currentNext ? ` · 下一步：${currentNext}` : ""}</div>}
                </>
              ) : current ? (
                <>
                  <div className="text-[10.5px] text-white/70">正在做</div>
                  <div className="line-clamp-3 text-[14px] font-semibold leading-snug">{current.title}</div>
                  <ul className="mt-1 space-y-1.5">
                    {current.stages.map((s) => {
                      const isNext = s.name === currentNext;
                      return (
                        <li key={s.name} className={`flex items-center gap-2 rounded-lg px-2 py-1 text-[12px] ${isNext ? "bg-white/[0.12] font-semibold" : s.done ? "text-white/85" : "text-white/50"}`}>
                          {s.done ? <CheckCircle className="h-3.5 w-3.5 text-emerald-300" aria-hidden /> : <Circle className="h-3.5 w-3.5" aria-hidden />}
                          {s.name}
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <>
                  <div className="text-[10.5px] text-white/70">从这里开始</div>
                  <ul className="space-y-1.5">
                    {CREATION_FLOW.map((s) => (
                      <li key={s.href}>
                        <Link href={s.href} className="flex items-center gap-2 rounded-lg px-2 py-1 text-[12px] text-white/85 hover:bg-white/10">
                          <span className="flex h-4 w-4 items-center justify-center rounded bg-white/15 text-[10px] tabular-nums">{s.step}</span>{s.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>
          {/* 漂浮的小卡：爆款元素（取得到才显示）、地基、本周已发 */}
          {info && info.elements.length > 0 && (
            <div className="hero-glass absolute right-0 top-4 w-[150px] rounded-2xl px-3 py-2.5 shadow-[0_14px_30px_-14px_rgb(0_0_0_/_0.4)]">
              <div className="mb-1.5 text-[11px] text-white/80">这条用了的爆款元素</div>
              <div className="flex flex-wrap gap-1">{info.elements.map((e) => <span key={e} className="rounded-full bg-white/20 px-2 py-0.5 text-[11px]">{e}</span>)}</div>
            </div>
          )}
          <div className="hero-glass absolute left-0 top-24 w-[128px] rounded-2xl px-3 py-2.5 shadow-[0_14px_30px_-14px_rgb(0_0_0_/_0.4)]">
            <div className="text-[11px] text-white/80">账号地基</div>
            <div className="text-[15px] font-bold">{setup.done} / {setup.total} 步</div>
            <div className="mt-0.5 text-[11px] text-white/80">{setup.done >= setup.total ? "已经打好" : "做完生成更准"}</div>
          </div>
          <div className="hero-glass absolute bottom-4 right-2 rounded-2xl px-3 py-2 text-[12px] shadow-[0_14px_30px_-14px_rgb(0_0_0_/_0.4)]">
            本周已发 {publishedThisWeek} / {publishedThisWeek + planned.length} 条
          </div>
        </div>
        </div>
      </div>
    </section>
  );
}
