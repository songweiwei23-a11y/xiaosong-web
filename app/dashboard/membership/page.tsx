"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Crown, Zap, Shield, Star } from "lucide-react";
import { SUBSCRIPTION_PLANS, quotaSummary, unsupportedFeatures, planSellingPoints, PAID_PERIOD_NOTE } from "@/lib/config/plans";
import { CountPackHero, countPackOpen } from "@/components/quota/CountPackPanel";
import { PurchaseKindSwitch, type PurchaseKind } from "@/components/quota/PurchaseKindSwitch";
import { SUPPORT_WECHAT } from "@/lib/config/contact";
import { WebSearchQuota } from '@/components/chat/WebSearchQuota';

/*
 * 价格和额度一律从 lib/config/plans.ts 取，页面只负责好看。
 *
 * 此前这里自己写了一份：企业版 599（首页和代码是 199，用户在首页看到
 * 199 点进来要付 599）、基础版 29（代码是 30）、额度写「基础 50 次、
 * 专业 200 次」（代码是 150 / 500）。四个地方各写各的，改一处漏三处。
 */

const membershipPlans = [
  {
    id: "free",
    name: SUBSCRIPTION_PLANS.free.name,
    price: SUBSCRIPTION_PLANS.free.price,
    period: "一次性体验",
    icon: Shield,
    color: "text-muted-foreground",
    bgColor: "bg-muted",
    // 「社区功能」没有做，撤了。权益一律从 planSellingPoints 取，不在页面上手写
    features: [...quotaSummary("free"), ...planSellingPoints("free")],
    limits: unsupportedFeatures("free"),
  },
  {
    id: "basic",
    name: SUBSCRIPTION_PLANS.basic.name,
    price: SUBSCRIPTION_PLANS.basic.price,
    period: "月",
    icon: Star,
    color: "text-primary",
    bgColor: "bg-primary/15",
    popular: false,
    features: [...quotaSummary("basic"), ...planSellingPoints("basic")],
    limits: [],
  },
  {
    id: "pro",
    name: SUBSCRIPTION_PLANS.pro.name,
    price: SUBSCRIPTION_PLANS.pro.price,
    period: "月",
    icon: Crown,
    color: "text-accent",
    bgColor: "bg-accent/15",
    popular: true,
    features: [...quotaSummary("pro"), ...planSellingPoints("pro")],
    limits: [],
  },
  {
    id: "enterprise",
    name: SUBSCRIPTION_PLANS.enterprise.name,
    price: SUBSCRIPTION_PLANS.enterprise.price,
    period: "月",
    icon: Zap,
    color: "text-orange-500",
    bgColor: "bg-amber-500/15",
    popular: false,
    features: [...quotaSummary("enterprise"), ...planSellingPoints("enterprise")],
    limits: [],
  },
];

interface Status {
  planId: string;
  planName: string;
  endDate: string | null;
  permanent: boolean;
  daysLeft: number | null;
  expired: { planName: string; endDate: string } | null;
}

const fmtDate = (s: string) =>
  new Date(s).toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });

export default function MembershipPage() {
  const router = useRouter();

  /*
   * 当前套餐原来是写死的：`const currentPlan = "free"; // 从用户数据获取`。
   * 付费会员打开这一页看到的也是"当前套餐：免费版"，而且还能再点一次
   * 自己正在用的那档去付款。现在从 /api/account 取真实状态。
   *
   * 取到之前是 null——这段时间不标任何"当前套餐"，免得先闪一下"免费版"。
   */
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => {
    fetch("/api/account")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setStatus(d))
      .catch(() => {});
  }, []);
  const currentPlan = status?.planId ?? null;

  // 顶部切换：「包月会员 / 次数包」。销售关闭时没有次数包标签，只显示套餐
  const packOpen = countPackOpen();
  const [tab, setTab] = useState<PurchaseKind>("plans");
  const showPlans = tab === "plans" || !packOpen;

  const handleUpgrade = (planId: string) => {
    // 免费版不用买；当前的付费套餐可以点——那是续费。
    // 续费从原到期日往后顺延，不会吞掉剩余天数（见 activationPlan）
    if (planId === "free") return;
    router.push(`/payment?plan=${planId}`);
  };

  return (
    <div className="max-w-7xl mx-auto p-6">
      {/* 页头横幅（2026-11-22 方案一）：标题、当前套餐、计费规则都放进渐变横幅，文字不变 */}
      <div className="hero-surface mb-12 rounded-[26px] px-5 py-8 text-center sm:px-10 sm:py-10">
        <h1 className="text-2xl sm:text-4xl font-bold mb-4">
          升级会员，获得更多创作额度
        </h1>
        <p className="text-lg text-white/85">
          全部会员开放全部创作板块；专业会员、高频会员另含深度研究报告（带出处的联网研究）
        </p>

        {/* 当前状态。到期时间在这之前全站没有任何地方显示 */}
        {status && (
          <div className="hero-glass mx-auto mt-6 inline-flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-xl px-5 py-3 text-sm">
            <span className="text-white/80">当前：</span>
            <span className="font-semibold">{status.planName}</span>
            {status.permanent && <span className="text-white/80">长期有效</span>}
            {status.endDate && (
              <span className="text-white/80">
                {fmtDate(status.endDate)} 到期
                {status.daysLeft !== null && (
                  <span className={status.daysLeft <= 7 ? "ml-1 font-medium text-amber-200" : "ml-1"}>
                    （还剩 {status.daysLeft} 天）
                  </span>
                )}
              </span>
            )}
            {status.expired && (
              <span className="text-amber-200">
                {status.expired.planName}已于 {fmtDate(status.expired.endDate)} 到期
              </span>
            )}
            <Link href="/dashboard/account" className="font-semibold text-white hover:underline">
              订单与账户 →
            </Link>
          </div>
        )}

        {/*
          原来这里有月付/年付切换。2026-09-27 起所有会员一律按月收费，切换撤掉，
          换成一句规则——没用完的不累计，付钱之前就得说清楚。
        */}
        <p className="mx-auto mt-6 max-w-xl text-[13px] leading-relaxed text-white/80">
          {PAID_PERIOD_NOTE}。免费版是新账号的一次性体验额度，用完不再重置。
        </p>
        {/* 这个小组件按浅底写的灰字，放在横幅里改成白字 */}
        <div className="mt-3 [&_.text-muted-foreground]:text-white/80 [&_.text-primary]:text-white"><WebSearchQuota /></div>
      </div>

      {/* 两类购买方式：包月会员 / 次数包（毛玻璃卡片，见 PurchaseKindSwitch）。销售关闭时不显示 */}
      <PurchaseKindSwitch value={tab} onChange={setTab} />

      {/* 会员套餐卡片 */}
      {showPlans && (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {membershipPlans.map((plan) => {
          const Icon = plan.icon;

          return (
            <div
              key={plan.id}
              // 2026-11-23 界面还原阶段 7（设计稿 PageMembership）：推荐那张整张横幅渐变、上浮一点；其他是白卡片
              className={`relative flex flex-col rounded-[20px] p-5 transition-all sm:p-6 ${
                plan.popular ? "hero-surface text-white lg:-translate-y-2" : "glass-panel hover:border-primary/30"
              } ${currentPlan === plan.id ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : ""}`}
            >
              {/* 推荐标签 */}
              {plan.popular && (
                <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                  <span className="rounded-full bg-white px-4 py-1 text-sm font-semibold text-[hsl(var(--hero-ink))] shadow-md">
                    🔥 推荐方案
                  </span>
                </div>
              )}

              {/* 当前套餐标签 */}
              {currentPlan === plan.id && (
                <div className="absolute -top-4 right-4">
                  <span className="bg-emerald-500 text-white px-3 py-1 rounded-full text-xs font-medium">
                    当前套餐
                  </span>
                </div>
              )}

              {/* 图标 */}
              <div className={`mb-4 inline-flex h-11 w-11 items-center justify-center rounded-[12px] ${plan.popular ? "hero-glass" : plan.bgColor}`}>
                <Icon className={`h-[22px] w-[22px] ${plan.popular ? "text-white" : plan.color}`} />
              </div>

              {/* 套餐名称 */}
              <h3 className={`mb-2 text-[20px] font-bold ${plan.popular ? "text-white" : "text-foreground"}`}>{plan.name}</h3>

              {/* 价格 */}
              <div className="mb-6">
                {plan.price === 0 ? (
                  <div className={`text-[32px] font-bold ${plan.popular ? "text-white" : "text-foreground"}`}>免费</div>
                ) : (
                  <>
                    <div className="flex items-baseline gap-1">
                      <span className={`text-[32px] font-bold tabular-nums ${plan.popular ? "text-white" : "text-foreground"}`}>¥{plan.price}</span>
                      <span className={plan.popular ? "text-white/80" : "text-muted-foreground"}>/{plan.period}</span>
                    </div>
                  </>
                )}
              </div>

              {/* 功能列表 */}
              <ul className="space-y-3 mb-6">
                {plan.features.map((feature, index) => (
                  <li key={index} className="flex items-start gap-2">
                    <span className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full ${plan.popular ? "bg-white/20" : "bg-primary/12 text-primary"}`}><Check className="h-3 w-3" /></span>
                    <span className={`text-[13px] ${plan.popular ? "text-white" : "text-foreground"}`}>{feature}</span>
                  </li>
                ))}
              </ul>

              {/* 限制列表 */}
              {plan.limits.length > 0 && (
                <ul className={`mb-6 space-y-2 border-t pt-4 ${plan.popular ? "border-white/25" : ""}`}>
                  {plan.limits.map((limit, index) => (
                    <li key={index} className="flex items-start gap-2">
                      <span className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full text-[11px] ${plan.popular ? "bg-white/10 text-white/70" : "bg-foreground/[0.05] text-muted-foreground"}`}>✕</span>
                      <span className={`text-[13px] ${plan.popular ? "text-white/75" : "text-muted-foreground"}`}>{limit}</span>
                    </li>
                  ))}
                </ul>
              )}

              {/*
                按钮。只有"正在用免费版"时免费版那张卡不可点；
                付费套餐是当前套餐时要能点——那是续费。
                原来一律"当前套餐就禁用"，一旦把当前套餐改成真实值，
                付费会员自己那张卡就变灰，想续费都点不了。
              */}
              {(() => {
                const isCurrent = currentPlan === plan.id;
                const isFree = plan.price === 0;
                const disabled = isFree;
                const label = isFree
                  ? isCurrent ? "当前套餐" : "免费使用"
                  : isCurrent ? "续费" : "立即升级";
                return (
                  <button
                    onClick={() => handleUpgrade(plan.id)}
                    disabled={disabled}
                    className={`mt-auto h-11 w-full rounded-[12px] font-semibold transition-colors ${
                      disabled
                        ? "cursor-not-allowed bg-muted text-muted-foreground"
                        : plan.popular
                        ? "hero-btn"
                        : "bg-primary/12 text-primary hover:bg-primary/20"
                    }`}
                  >
                    {label}
                  </button>
                );
              })()}
            </div>
          );
        })}
      </div>

      )}

      {/* 次数包大卡片：只在「次数包」标签下显示；销售关闭时 countPackOpen 为假，不出现 */}
      {tab === "pack" && packOpen && (
        <div className="mx-auto max-w-4xl">
          <CountPackHero />
        </div>
      )}

      {/* 常见问题 */}
      <div className="mt-10 sm:mt-14">
        <h2 className="mb-4 text-center text-[20px] font-bold text-foreground">常见问题</h2>
        <div className="grid gap-4 md:grid-cols-2 [&>div]:glass-panel [&>div]:rounded-[20px] [&>div]:px-5 [&>div]:py-4">
          <div>
            <h3 className="font-semibold text-foreground mb-2">如何支付？</h3>
            <p className="text-muted-foreground text-sm">
              支付宝或微信扫码付款，付完上传付款截图，我们核对后开通。
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-foreground mb-2">可以退款吗？</h3>
            <p className="text-muted-foreground text-sm">
              虚拟商品开通后不支持无理由退款。购买前有疑问可以先问清楚再买。
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-foreground mb-2">额度什么时候重置？</h3>
            <p className="text-muted-foreground text-sm">
              会员按月计费，每期一个月。当期没用完的次数到期清零，不累计到下一期；
              每期开始时额度回满，提前续费同档套餐不立即重置当期额度。免费版为一次性体验额度。
              定位各板块共享定位额度；脚本、起号、开篇共享脚本额度。
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-foreground mb-2">购买会员遇到问题如何联系？</h3>
            <p className="text-muted-foreground text-sm">
              请添加微信：{SUPPORT_WECHAT}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
