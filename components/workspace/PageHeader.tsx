"use client";

import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  Award, BarChart3, BookOpen, CalendarRange, Check, CheckCircle, CircleHelp, Clapperboard, Clock, Compass,
  CircleUser, FileText, Film, Handshake, LayoutGrid, Lightbulb, Mic, ScrollText, Shuffle, Sparkles, Stethoscope, Tag, Target, TrendingUp, UserRound, Wallet,
} from "lucide-react";
import { CREATION_FLOW, creationStepOf } from "@/lib/creation-chain";
import { stageRoute } from "@/lib/resume";
import { remainingFor, useShellStatus } from "@/components/shell/shellStatus";
import { openHistoryPanel, useBannerSlot, useHistoryInfo } from "./workspaceContext";
import { useSetupProgress } from "@/hooks/useSetupProgress";

/**
 * 工作区页面的标题头。
 *
 * 2026-11-22 界面整改（方案一「紫幕舞台」）：从一行素标题改成渐变页头横幅，
 * 和首页的大横幅是一套——每个板块一进来就有统一的「这是哪、做什么」。
 *
 * 2026-11-23 界面还原阶段 4（设计稿 T2）：
 * - 通栏：在 WorkspaceLayout 里时挂到两栏上方的横幅位（portal），不再挤在左栏里；
 *   不在工作区里的页面（使用说明、月报）照旧原地显示。
 * - 右侧胶囊：页面带进来的上下文（meta，如「已带入：创作方向」）、这个功能本期还剩几次、
 *   「历史选题 · n」按钮（HistoryPanel 登记的，点了滚过去并展开）。
 * - 流水线：正在做的那条作品做过的环节打勾（和侧边栏同一个口径），当前这步写「· 现在」。
 *
 * 图标按页面地址取（PAGE_ICONS），不用每个页面自己传。
 */
const ICON_CLASS = "h-6 w-6";
const PAGE_ICONS: Record<string, React.ReactNode> = {
  "/dashboard/content-plan": <CalendarRange className={ICON_CLASS} aria-hidden />,
  "/dashboard/direction": <Compass className={ICON_CLASS} aria-hidden />,
  "/dashboard/topic": <Lightbulb className={ICON_CLASS} aria-hidden />,
  "/dashboard/script": <FileText className={ICON_CLASS} aria-hidden />,
  "/dashboard/storyboard": <Film className={ICON_CLASS} aria-hidden />,
  "/dashboard/title": <Tag className={ICON_CLASS} aria-hidden />,
  "/dashboard/review": <CheckCircle className={ICON_CLASS} aria-hidden />,
  "/dashboard/breakdown": <Clapperboard className={ICON_CLASS} aria-hidden />,
  "/dashboard/remix": <Shuffle className={ICON_CLASS} aria-hidden />,
  "/dashboard/positioning": <Target className={ICON_CLASS} aria-hidden />,
  "/dashboard/business-positioning": <Wallet className={ICON_CLASS} aria-hidden />,
  "/dashboard/content-positioning": <LayoutGrid className={ICON_CLASS} aria-hidden />,
  "/dashboard/creative-brief": <ScrollText className={ICON_CLASS} aria-hidden />,
  "/dashboard/industry-advice": <Stethoscope className={ICON_CLASS} aria-hidden />,
  "/dashboard/interview": <Mic className={ICON_CLASS} aria-hidden />,
  "/dashboard/deal-reason": <Award className={ICON_CLASS} aria-hidden />,
  "/dashboard/knowledge": <BookOpen className={ICON_CLASS} aria-hidden />,
  "/dashboard/help": <CircleHelp className={ICON_CLASS} aria-hidden />,
  "/dashboard/report": <BarChart3 className={ICON_CLASS} aria-hidden />,
  "/dashboard/profiles": <UserRound className={ICON_CLASS} aria-hidden />,
  "/dashboard/benchmark": <TrendingUp className={ICON_CLASS} aria-hidden />,
  "/dashboard/account": <CircleUser className={ICON_CLASS} aria-hidden />,
  "/dashboard/agent": <Handshake className={ICON_CLASS} aria-hidden />,
  "/history": <Clock className={ICON_CLASS} aria-hidden />,
};

/** 页面 → 计次的功能（lib/config/plans 的 COUNTED_FEATURES）。不计次的页面不显示「还剩」 */
const PAGE_FEATURE: Record<string, string> = {
  "/dashboard/topic": "topic",
  "/dashboard/script": "script",
  "/dashboard/storyboard": "storyboard",
  "/dashboard/title": "title",
  "/dashboard/review": "review",
  "/dashboard/breakdown": "breakdown",
  "/dashboard/remix": "remix",
  "/dashboard/direction": "direction",
  // 内容规划和创作方向共用一项额度（lib/task-type）
  "/dashboard/content-plan": "direction",
  "/dashboard/positioning": "positioning",
  // 定位这一族（深挖、简报、行业建议）共用账号定位的额度（lib/task-type）
  "/dashboard/business-positioning": "positioning",
  "/dashboard/content-positioning": "positioning",
  "/dashboard/creative-brief": "positioning",
  "/dashboard/industry-advice": "positioning",
  "/dashboard/interview": "interview",
  "/dashboard/deal-reason": "dealReason",
  "/dashboard/knowledge": "knowledge",
};

/**
 * 地基三步（设计稿 PagePositioning 横幅下排，2026-11-23 阶段 5）：个人档案 → 账号定位 → 创作简报。
 * 在这几页（和定位的两个深挖页）横幅下面画，做过的打勾、本页高亮、第一个没做的标「下一步」。
 */
const FOUNDATION_PAGES = new Set(["/dashboard/positioning", "/dashboard/creative-brief", "/dashboard/business-positioning", "/dashboard/content-positioning"]);
const FOUNDATION_NAMES: Record<string, string> = { profile: "个人档案", positioning: "账号定位", brief: "创作简报" };
const FOUNDATION_HREF: Record<string, string> = { profile: "/dashboard/profiles", positioning: "/dashboard/positioning", brief: "/dashboard/creative-brief" };

export function PageHeader({
  title,
  subtitle,
  action,
  meta,
}: {
  title: string;
  subtitle?: string;
  /** 右侧操作区，例如「一键示例」这类次要按钮 */
  action?: React.ReactNode;
  /** 右侧上下文胶囊的文字，例如「已带入：创作方向」 */
  meta?: React.ReactNode;
}) {
  const pathname = usePathname();
  const slot = useBannerSlot();
  const { steps: setup } = useSetupProgress();
  const showFoundation = !!pathname && FOUNDATION_PAGES.has(pathname) && setup.length > 0;
  const nextSetup = setup.find((s) => !s.done)?.key;
  const shell = useShellStatus();
  const historyInfo = useHistoryInfo();

  const icon = (pathname && PAGE_ICONS[pathname]) || <Sparkles className={ICON_CLASS} aria-hidden />;
  const current = creationStepOf(pathname);
  const remaining = remainingFor(shell.quota, (pathname && PAGE_FEATURE[pathname]) || null);
  // 正在做的那条作品做过哪些环节（侧边栏同一口径：选了题就算选题做过）
  const work = shell.works?.[0] ?? null;
  const doneHrefs = new Set((work?.stages ?? []).filter((s) => s.done || s.name === "选题策划").map((s) => stageRoute(s.name)));

  const header = (
    <header className="hero-surface rounded-[22px] px-5 py-4 sm:px-6 sm:py-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span className="hero-glass flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-[15px]">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-[21px] font-bold tracking-wide sm:text-[24px]">{title}</h1>
          {subtitle && <p className="mt-1 text-[13px] leading-relaxed text-white/85">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {meta && <span className="hero-glass flex h-8 max-w-[22rem] items-center gap-1.5 truncate rounded-full px-3 text-[12.5px]"><Compass className="h-3.5 w-3.5 shrink-0" aria-hidden />{meta}</span>}
          {remaining !== null && <span className="hero-glass flex h-8 items-center rounded-full px-3 text-[12.5px]">本期还剩 {remaining} 次</span>}
          {historyInfo && (
            <button type="button" onClick={openHistoryPanel} className="hero-glass flex h-9 items-center gap-1.5 rounded-[11px] px-3.5 text-[13px]">
              <Clock className="h-[15px] w-[15px]" aria-hidden />
              {historyInfo.title} · {historyInfo.count}
            </button>
          )}
          {/* 页面传进来的按钮原本是给浅底写的（如 text-primary），压在渐变上看不清，统一改白字 */}
          {action && <div className="hero-action shrink-0">{action}</div>}
        </div>
      </div>

      {showFoundation && (
        <nav aria-label="地基三步" className="mt-4 flex flex-wrap items-center gap-1.5">
          {setup.map((s, i) => {
            const here = FOUNDATION_HREF[s.key] === pathname;
            const tag = here ? "本页" : s.key === nextSetup ? "下一步" : null;
            return (
              <span key={s.key} className="flex items-center gap-1.5">
                {i > 0 && <span aria-hidden className="h-px w-2.5 bg-white/35 sm:w-3.5" />}
                <Link
                  href={FOUNDATION_HREF[s.key]}
                  aria-current={here ? "step" : undefined}
                  className={`flex h-[30px] items-center gap-1.5 rounded-[10px] px-2.5 text-[12px] transition-colors ${
                    here ? "hero-btn" : s.done ? "bg-white/[0.14] text-white hover:bg-white/25" : "bg-white/[0.08] text-white/75 hover:bg-white/[0.16] hover:text-white"
                  }`}
                >
                  {s.done ? <Check className="h-[13px] w-[13px]" strokeWidth={2.6} aria-hidden /> : <span className="tabular-nums">{s.index}</span>}
                  第 {s.index} 步{tag ? ` · ${tag}` : ""} · {FOUNDATION_NAMES[s.key] ?? s.title}
                  {s.done && <span className={here ? "font-bold" : "text-white/80"}>· 已完成</span>}
                </Link>
              </span>
            );
          })}
        </nav>
      )}

      {current && (
        <nav aria-label="创作主线" className="mt-4 flex flex-wrap items-center gap-1.5">
          {CREATION_FLOW.map((s, i) => {
            const isNow = s.step === current.step;
            const isDone = !isNow && doneHrefs.has(s.href);
            // 前面的步骤只是「在这之前」，不代表用户做过：没做过的不打勾，只比后面的亮一点
            const isBefore = s.step < current.step;
            return (
              <span key={s.href} className="flex items-center gap-1.5">
                {i > 0 && <span aria-hidden className="h-px w-2.5 bg-white/35 sm:w-3.5" />}
                <Link
                  href={s.href}
                  aria-current={isNow ? "step" : undefined}
                  title={isDone ? `${s.name}（正在做的作品已做过）` : s.name}
                  className={`flex h-[30px] items-center gap-1.5 rounded-[10px] px-2.5 text-[12px] transition-colors ${
                    isNow
                      ? "hero-btn"
                      : isDone || isBefore
                        ? "bg-white/[0.14] text-white hover:bg-white/25"
                        : "bg-white/[0.08] text-white/75 hover:bg-white/[0.16] hover:text-white"
                  }`}
                >
                  {isDone ? <Check className="h-[13px] w-[13px]" strokeWidth={2.6} aria-hidden /> : <span className="tabular-nums">{s.step}</span>}
                  {s.name}
                  {isNow && <span className="font-bold">· 现在</span>}
                </Link>
              </span>
            );
          })}
        </nav>
      )}
    </header>
  );

  // 在工作区里：挂到通栏横幅位；横幅位还没挂好的那一帧先不画，免得在左栏闪一下
  if (slot !== undefined) return slot ? createPortal(header, slot) : null;
  return <div className="mb-5">{header}</div>;
}
