"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Crown, AlertCircle } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

interface QuotaInfo {
  plan: string;
  planName: string;
  totalUsed?: number;
  totalLimit?: number;
  features?: Array<{ remaining: number; total: number }>;
}

/**
 * 15元入门套餐强制付费拦截。
 *
 * 新用户注册后，所有功能的额度都是0（计数器已设到上限），
 * 必须支付15元开通入门套餐后才能使用。
 *
 * 这个弹窗无法关闭，强制用户去付款页面。
 */
export function MustPayPrompt() {
  const [mustPay, setMustPay] = useState(false);
  const [planName, setPlanName] = useState("入门套餐");

  useEffect(() => {
    const checkQuota = async () => {
      try {
        const response = await fetch("/api/quota/check", { cache: "no-store" });
        if (!response.ok) return;

        const data: QuotaInfo = await response.json();

        // 判断是否是入门套餐（free）且完全没有额度
        if (data.plan === 'free') {
          setPlanName(data.planName || '入门套餐');

          // 检查是否所有功能都已用完（计数器 = 上限）
          const hasAnyQuota = data.features && data.features.some(f => f.remaining > 0);

          if (!hasAnyQuota) {
            setMustPay(true);
          }
        }
      } catch (error) {
        console.error('[MustPayPrompt] 检查额度失败:', error);
      }
    };

    checkQuota();
  }, []);

  if (!mustPay) return null;

  return (
    <Dialog open={true} onOpenChange={() => {}}>
      <DialogContent
        className="sm:max-w-md"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl">
            <Crown className="w-6 h-6 text-amber-500" />
            开通{planName}开始使用
          </DialogTitle>
          <DialogDescription className="text-base pt-2">
            感谢注册开物！为了开始使用所有创作功能，请先开通{planName}。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-sm text-amber-800">
              <p className="font-medium mb-1">为什么需要付费？</p>
              <p className="text-amber-700">
                {planName}是一次性体验额度，支付15元后即可使用所有创作功能。
                用完后可升级到基础会员（¥49/月）、专业会员（¥99/月）或高频会员（¥199/月）。
              </p>
            </div>
          </div>

          <div className="bg-primary/5 rounded-lg p-4">
            <p className="text-sm font-medium mb-2">开通后立即获得：</p>
            <ul className="text-sm space-y-1.5 text-muted-foreground">
              <li>✓ 选题策划：5次</li>
              <li>✓ 脚本生成：5次</li>
              <li>✓ 账号定位：5次</li>
              <li>✓ 自由对话：10次</li>
              <li>✓ 知识库查询：10次</li>
              <li>✓ 其他功能：3-5次</li>
            </ul>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <Link
            href="/payment?plan=free"
            className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-purple-600 to-purple-500 text-white px-6 py-3 rounded-lg font-semibold hover:from-purple-700 hover:to-purple-600 transition-all shadow-lg hover:shadow-xl"
          >
            <Crown className="w-5 h-5" />
            立即开通 ¥15
          </Link>

          <p className="text-xs text-center text-muted-foreground">
            开通即表示同意 <Link href="/terms" className="underline">服务条款</Link> 和 <Link href="/privacy" className="underline">隐私政策</Link>
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
