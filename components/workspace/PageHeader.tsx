"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  Award, BarChart3, BookOpen, CalendarRange, CheckCircle, CircleHelp, Clapperboard, Compass,
  FileText, Film, Lightbulb, Shuffle, Sparkles, Tag, Target,
} from "lucide-react";
import { CREATION_FLOW, creationStepOf } from "@/lib/creation-chain";

/**
 * 工作区页面的标题头。
 *
 * 2026-11-22 界面整改（方案一「紫幕舞台」）：从一行素标题改成渐变页头横幅，
 * 和首页的大横幅是一套——每个板块一进来就有统一的「这是哪、做什么」。
 *
 * - 图标按页面地址取（PAGE_ICONS），不用每个页面自己传，十几个页面的写法不用动；
 * - 主线六步（lib/creation-chain）的页面，横幅里多一条流水线：做过的、当前这步、后面的，
 *   点哪一步就去哪一步。其余板块（审稿、拆解、二创、定位……）只有标题，不画流水线；
 * - 横幅只在这一块用彩色，正文区仍是白卡片，色彩越少越显眼。
 *
 * 原先「标题不上色、不加图标」的取舍是为了统一八个页面各写各的乱象；
 * 现在统一由这里画，页面之间仍是同一个样子，只是整体换成了更有精神的一套。
 */
const ICON_CLASS = "h-[22px] w-[22px]";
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
  "/dashboard/deal-reason": <Award className={ICON_CLASS} aria-hidden />,
  "/dashboard/knowledge": <BookOpen className={ICON_CLASS} aria-hidden />,
  "/dashboard/help": <CircleHelp className={ICON_CLASS} aria-hidden />,
  "/dashboard/report": <BarChart3 className={ICON_CLASS} aria-hidden />,
};

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  /** 右侧操作区，例如「一键示例」这类次要按钮 */
  action?: React.ReactNode;
}) {
  const pathname = usePathname();
  const icon = (pathname && PAGE_ICONS[pathname]) || <Sparkles className={ICON_CLASS} aria-hidden />;
  const current = creationStepOf(pathname);

  return (
    <header className="hero-surface mb-5 rounded-[22px] px-5 py-4 sm:px-6 sm:py-5">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <span className="hero-glass flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px]">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-[21px] font-bold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1 text-[13px] leading-relaxed text-white/85">{subtitle}</p>}
        </div>
        {/* 页面传进来的按钮原本是给浅底写的（如 text-primary），压在渐变上看不清，统一改白字 */}
        {action && <div className="hero-action shrink-0 pt-1">{action}</div>}
      </div>

      {current && (
        <nav aria-label="创作主线" className="mt-4 flex flex-wrap items-center gap-1.5">
          {CREATION_FLOW.map((s, i) => {
            const isNow = s.step === current.step;
            // 前面的步骤只是「在这之前」，不代表用户做过，所以不打勾，只比后面的亮一点
            const isBefore = s.step < current.step;
            return (
              <span key={s.href} className="flex items-center gap-1.5">
                {i > 0 && <span aria-hidden className="h-px w-2.5 bg-white/35 sm:w-3.5" />}
                <Link
                  href={s.href}
                  aria-current={isNow ? "step" : undefined}
                  title={s.name}
                  className={`flex h-7 items-center gap-1.5 rounded-[9px] px-2 text-[12px] transition-colors ${
                    isNow
                      ? "hero-btn"
                      : isBefore
                        ? "bg-white/[0.16] text-white hover:bg-white/25"
                        : "bg-white/[0.08] text-white/75 hover:bg-white/[0.16] hover:text-white"
                  }`}
                >
                  <span className="tabular-nums">{s.step}</span>
                  {s.short}
                </Link>
              </span>
            );
          })}
        </nav>
      )}
    </header>
  );
}
