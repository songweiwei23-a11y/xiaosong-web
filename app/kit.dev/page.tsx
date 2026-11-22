import Link from "next/link";
import { notFound } from "next/navigation";
import { KitShowcase } from "@/components/kit/Showcase";

/**
 * 组件陈列页（界面还原计划阶段 1，2026-11-23）：把 components/kit 的每个件按设计稿摆出来，
 * 本地对稿用。正式站直接 404，不对外。
 *
 * 地址带「.dev」是有意的：带扩展名的路径不过首页门票（lib/site-gate 的 isGateExempt），
 * 本地不用登录就能看。
 */
export default function KitPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <>
      <nav className="mx-auto flex max-w-6xl justify-end px-6 pt-4">
        <Link href="/dashboard" className="inline-flex h-[34px] items-center rounded-[10px] bg-primary/12 px-3.5 text-[12.5px] font-semibold text-primary">
          回工作台
        </Link>
      </nav>
      <KitShowcase />
    </>
  );
}
