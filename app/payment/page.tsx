"use client";

import { Suspense, useState, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { isUsableQrcodeUrl } from "@/lib/payment-qrcode";
import {
  ArrowLeft, Upload, Loader2, CheckCircle2, Clock, XCircle, QrCode, Info,
} from "lucide-react";
import { notify } from "@/components/ui/feedback";
import { supabase } from "@/lib/supabase/client";
import { getPlan, SUBSCRIPTION_PLANS, quotaSummary, PAID_PERIOD_NOTE } from "@/lib/config/plans";
import { SUPPORT_WECHAT } from "@/lib/config/contact";
import {
  countPackById, countPackPurchaseBlock, COUNT_PACK_RULES, type CountPack,
} from "@/lib/config/count-packs";
import { packValidityText } from "@/components/quota/CountPackPanel";

/*
 * 付款页。
 *
 * 改造前这一页是纯演示：handlePayment 只是 setTimeout 一秒，
 * confirmPayment 直接弹「支付成功！会员已升级」然后跳回工作台——
 * 什么都没发生，既没有订单也没有开通。这是最坏的一种假，
 * 它告诉用户事情办成了。
 *
 * 现在的真实流程（人工核对，不接第三方支付接口）：
 *   1. 按 URL 里的套餐下单，金额由服务端按 plans.ts 现取，前端传什么都不算
 *   2. 显示管理员配置的收款码
 *   3. 用户转账后上传截图，订单进入待审
 *   4. 管理员在后台放行，会员开通
 */

type Step = "confirm" | "pay" | "done";

/** 次数包的权益说明（付款前就让人看到）：次数、扣减顺序、有效期、可以再买 */
function packBenefits(pack: CountPack): string[] {
  return [
    `${pack.credits} 次创作额度，每次创作扣 ${COUNT_PACK_RULES.costPerCreation} 次（知识库查询不计入）`,
    "会员额度用完后自动使用，会员额度优先",
    pack.validDays === null ? "次数没有时间限制，不会过期" : `${packValidityText(pack)}，到期未用完的次数作废`,
    "用完可以再买",
  ];
}

interface Order {
  id: string;
  plan_id: string;
  plan_name: string;
  amount: number;
  billing_cycle: string;
  payment_method: string;
  status: string;
  review_note?: string | null;
}

const METHODS = [
  { value: "alipay", label: "支付宝" },
  { value: "wechat", label: "微信支付" },
] as const;

function PaymentContent() {
  const searchParams = useSearchParams();

  const planId = searchParams?.get("plan") || "basic";
  // 所有会员一律按月收费。老链接上带着 cycle=yearly 也按月付，下单接口同样只开月付

  // 次数包和会员套餐走同一个付款流程（下单、收款码、上传截图、待审），只是价格、权益、文案不同
  const pack = countPackById(planId);
  const packBlock = pack ? countPackPurchaseBlock(pack.id) : null;

  const plan = getPlan(planId);
  // 【2026-12-23 收费调整】free 套餐现在是15元入门套餐，需要付费
  // 判断是否可付费：次数包看是否被阻止，会员套餐看价格是否 > 0
  const isPayable = pack ? packBlock === null : planId in SUBSCRIPTION_PLANS && plan.price > 0;
  const amount = pack ? pack.price ?? 0 : plan.price;
  const productName = pack ? pack.displayName : plan.name;

  const [method, setMethod] = useState<"alipay" | "wechat">("alipay");
  const [step, setStep] = useState<Step>("confirm");
  const [order, setOrder] = useState<Order | null>(null);
  const [qrcodes, setQrcodes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  // 收款码：表的 RLS 允许登录用户读，这里直接取
  useEffect(() => {
    supabase
      .from("payment_qrcodes")
      .select("payment_method, qrcode_url, is_active")
      .then(({ data }) => {
        const map: Record<string, string> = {};
        for (const q of data ?? []) {
          if (q.is_active && isUsableQrcodeUrl(q.qrcode_url)) map[q.payment_method] = q.qrcode_url;
        }
        setQrcodes(map);
      });
  }, []);

  const createOrder = useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, paymentMethod: method }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "下单失败");
      setOrder(data);
      setStep(data.status === "reviewing" ? "done" : "pay");
    } catch (e: any) {
      notify(e?.message || "下单失败");
    } finally {
      setBusy(false);
    }
  }, [planId, method]);

  const uploadProof = async (file: File) => {
    if (!order) return;
    setBusy(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("登录已过期，请重新登录");

      // 路径首段必须是自己的 user id——存储桶的 RLS 就是按这个判归属的
      const ext = file.name.split(".").pop() || "jpg";
      const path = `${user.id}/${order.id}-${Date.now()}.${ext}`;

      const { error: upErr } = await supabase.storage
        .from("payment-proofs")
        .upload(path, file, { upsert: false });
      if (upErr) throw new Error("图片上传失败：" + upErr.message);

      const res = await fetch("/api/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, proofPath: path, paymentMethod: method }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "提交失败");

      setOrder(data);
      setStep("done");
      notify("凭证已提交，等待管理员确认");
    } catch (e: any) {
      notify(e?.message || "提交失败");
    } finally {
      setBusy(false);
    }
  };

  if (!isPayable) {
    return (
      <Shell>
        <div className="glass-panel rounded-2xl p-5 sm:p-8 text-center">
          <p className="text-[14px] text-foreground">{packBlock ?? "这个套餐不需要付费"}</p>
          <Link href="/dashboard/membership" className="mt-3 inline-block text-[13px] text-primary">
            回去选套餐
          </Link>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="grid gap-4 md:grid-cols-[1fr_1.1fr]">
        {/* 订单 */}
        <section className="glass-panel rounded-2xl p-6">
          <h2 className="mb-5 text-[16px] font-semibold text-foreground">订单详情</h2>

          <dl className="space-y-3 text-[13px]">
            <Row label="套餐" value={productName} />
            {pack ? (
              <Row label="有效期" value={packValidityText(pack)} />
            ) : (
              <Row label="计费周期" value="月付（一期一个月）" />
            )}
            <div className="flex items-baseline justify-between border-t border-border/60 pt-3">
              <dt className="text-muted-foreground">应付金额</dt>
              <dd className="text-[24px] font-semibold tabular-nums text-foreground">¥{amount}</dd>
            </div>
          </dl>

          <div className="mt-5 rounded-xl border border-border/60 p-4">
            <p className="mb-2 text-[12px] font-medium text-foreground">开通后你将获得</p>
            <ul className="space-y-1">
              {(pack ? packBenefits(pack) : quotaSummary(planId)).map((l) => (
                <li key={l} className="flex gap-1.5 text-[12px] text-muted-foreground">
                  <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0 text-primary" />
                  {l}
                </li>
              ))}
            </ul>
            {/* 付钱之前就说清楚：没用完的不累计。事后才知道，就是纠纷 */}
            <p className="mt-2 border-t border-border/60 pt-2 text-[11.5px] leading-relaxed text-muted-foreground">
              {pack
                ? pack.validDays === null
                  ? "次数包一次付款，到账后没有时间限制，次数不会过期。"
                  : "次数包一次付款，到账后在有效期内使用，到期未用完的次数作废。"
                : `${PAID_PERIOD_NOTE}。`}
            </p>
          </div>
        </section>

        {/* 付款 */}
        <section className="glass-panel rounded-2xl p-6">
          {step === "confirm" && (
            <>
              <h2 className="mb-5 text-[16px] font-semibold text-foreground">选择付款方式</h2>
              <div className="mb-5 grid grid-cols-2 gap-2">
                {METHODS.map((m) => (
                  <button
                    key={m.value}
                    onClick={() => setMethod(m.value)}
                    className={`glass-interactive rounded-xl border px-4 py-3 text-[13px] ${
                      method === m.value ? "glass-selected text-foreground" : "glass-panel text-muted-foreground"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {/*
                不支持无理由退款这件事，原来只写在首页和价格页上，
                真正付钱的这一页一个字都没提。付款前必须让人看到——
                事后才知道退不了，是最容易变成纠纷的情形。
              */}
              <p className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
                {pack ? "次数包" : "会员"}属于虚拟商品，<span className="font-medium text-foreground">{pack ? "到账后" : "开通后"}不支持无理由退款</span>，目前也暂不支持开发票。
                付款即表示同意
                <Link href="/terms" target="_blank" className="mx-0.5 text-primary hover:underline">服务条款</Link>。
                有疑问请先加客服微信 {SUPPORT_WECHAT} 问清楚再付款。
              </p>

              <button
                onClick={createOrder}
                disabled={busy}
                className="brand-gradient flex w-full items-center justify-center gap-2 rounded-xl py-3 text-[14px] font-medium text-white disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />}
                生成订单并显示收款码
              </button>

              <p className="mt-3 flex items-start gap-1.5 text-[11.5px] text-muted-foreground">
                <Info className="mt-px h-3.5 w-3.5 shrink-0" />
                目前为人工确认：转账后上传截图，管理员核对后为你开通，通常当天处理。
              </p>
            </>
          )}

          {step === "pay" && order && (
            <>
              <h2 className="mb-1 text-[16px] font-semibold text-foreground">
                扫码转账 ¥{order.amount}
              </h2>
              <p className="mb-4 text-[12px] text-muted-foreground">
                订单号 {order.id.slice(0, 8)} · {METHODS.find((m) => m.value === method)?.label}
              </p>

              {qrcodes[method] ? (
                <div className="mb-5 flex justify-center">
                  <div className="rounded-2xl bg-white p-3">
                    <Image
                      src={qrcodes[method]}
                      alt="收款二维码"
                      width={200}
                      height={200}
                      unoptimized
                      className="h-[200px] w-[200px] object-contain"
                    />
                  </div>
                </div>
              ) : (
                // 收款码没配时如实说明，不要显示一个空白框让用户对着扫
                <div className="mb-5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-[12.5px] text-muted-foreground">
                  管理员还没有上传{METHODS.find((m) => m.value === method)?.label}收款码，
                  请换一种付款方式，或联系客服获取收款账号。订单已经生成，
                  转账后回到这里上传截图即可。
                </div>
              )}

              <label className="glass-panel glass-interactive flex cursor-pointer items-center justify-center gap-2 rounded-xl py-3 text-[13.5px] font-medium text-foreground">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {busy ? "提交中…" : "上传转账截图"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) uploadProof(f);
                  }}
                />
              </label>

              <p className="mt-3 text-[11.5px] text-muted-foreground">
                截图需能看清金额和时间。上传后订单进入待审，可以关掉页面。
              </p>
            </>
          )}

          {step === "done" && order && <OrderStatus order={order} pack={!!pack} />}
        </section>
      </div>
    </Shell>
  );
}

function OrderStatus({ order, pack }: { order: Order; pack: boolean }) {
  if (order.status === "approved") {
    return (
      <div className="py-6 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
        <p className="mt-3 text-[15px] font-semibold text-foreground">{pack ? "已到账" : "已开通"}</p>
        <p className="mt-1 text-[12.5px] text-muted-foreground">
          {pack ? `${order.plan_name} 已到账，可以开始使用` : `${order.plan_name} 已生效`}
        </p>
        <Link href="/dashboard" className="mt-4 inline-block text-[13px] text-primary">
          回到工作台
        </Link>
      </div>
    );
  }

  if (order.status === "rejected") {
    return (
      <div className="py-6 text-center">
        <XCircle className="mx-auto h-10 w-10 text-destructive" />
        <p className="mt-3 text-[15px] font-semibold text-foreground">凭证未通过</p>
        <p className="mt-1 text-[12.5px] text-muted-foreground">
          {order.review_note || "请确认转账金额与订单一致后重新提交"}
        </p>
        <Link href="/dashboard/membership" className="mt-4 inline-block text-[13px] text-primary">
          重新下单
        </Link>
      </div>
    );
  }

  return (
    <div className="py-6 text-center">
      <Clock className="mx-auto h-10 w-10 text-amber-500" />
      <p className="mt-3 text-[15px] font-semibold text-foreground">已提交，等待确认</p>
      <p className="mt-1 text-[12.5px] text-muted-foreground">
        {pack
          ? `管理员核对到账后，${order.plan_name} 的次数会加到你的账户，通常当天处理。`
          : `管理员核对后会为你开通 ${order.plan_name}，通常当天处理。`}
      </p>
      {/* 体检 P1-4：进度说清楚——等的是什么、多久、超时找谁 */}
      <ol className="mx-auto mt-4 flex max-w-xs flex-col gap-1.5 text-left text-[12px] text-muted-foreground">
        <li>✅ 已提交付款截图</li>
        <li>⏳ 管理员核对到账（通常当天）</li>
        <li>○ {pack ? "次数到账，可以开始使用" : "开通会员，额度回满"}</li>
      </ol>
      <p className="mt-3 text-[11.5px] text-muted-foreground">
        超过一个工作日仍未开通，加客服微信 {SUPPORT_WECHAT} 并说明订单号，我们马上看。
      </p>
      <p className="mt-1 text-[11.5px] text-muted-foreground">订单号 {order.id.slice(0, 8)}</p>
      <Link href="/dashboard" className="mt-4 inline-block text-[13px] text-primary">
        先回工作台
      </Link>
    </div>
  );
}

function Row({ label, value, muted, strike }: { label: string; value: string; muted?: boolean; strike?: boolean }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={`${muted ? "text-muted-foreground" : "font-medium text-foreground"} ${strike ? "line-through" : ""}`}>
        {value}
      </dd>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen py-12">
      <div className="mx-auto max-w-3xl px-6">
        <Link
          href="/dashboard/membership"
          className="-my-2 mb-4 inline-flex items-center gap-2 py-2 text-[13px] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          返回套餐选择
        </Link>
        {children}
      </div>
    </div>
  );
}

export default function PaymentPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-[13px] text-muted-foreground">加载中…</div>}>
      <PaymentContent />
    </Suspense>
  );
}
