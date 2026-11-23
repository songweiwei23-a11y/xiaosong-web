"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useInFormCard } from "@/components/workspace/workspaceContext";

/**
 * 可折叠的字段分组。
 *
 * 两种样子：
 * - 在创作工作区左栏的「填写条件」白卡里（2026-11-23 界面还原阶段 4，设计稿 T2）：
 *   编号分段——淡紫编号块 + 段名 + 右侧小字，段与段之间虚线，不再一段一张卡。
 *   编号用 CSS 计数器按出现顺序自动排（.kw-sec-num，见 globals.css），
 *   各页面不用自己数，某段按条件隐藏了后面的号也会跟着补上。
 * - 别处：原来的玻璃小卡，组标题是一行小号字。
 *
 * 折叠能力两种都保留：进阶设置这类默认收起，不占视线。
 */
export function CollapsibleSection({
  title,
  icon: Icon,
  hint,
  defaultOpen = true,
  numbered = true,
  children,
}: {
  title: string;
  /** 仅在旧样式里作为小提示显示 */
  icon?: any;
  /** 段名右侧的小字（如「来自档案」「不选就由 AI 推荐」），只在表单卡里显示 */
  hint?: React.ReactNode;
  defaultOpen?: boolean;
  /** 表单卡里是否编号。档案近况、素材库这类「自动带上的信息」不是要填的段，不占编号 */
  numbered?: boolean;
  children: React.ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const inForm = useInFormCard();

  if (inForm) {
    return (
      <div className="kw-sec border-b border-dashed border-border pb-3.5 last:border-b-0 last:pb-0">
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          aria-expanded={isOpen}
          className="group flex w-full items-center gap-2 text-left text-[13px] font-semibold text-foreground"
        >
          {numbered && <span aria-hidden className="kw-sec-num" />}
          <span className="min-w-0">{title}</span>
          {hint && <small className="ml-auto truncate pl-2 text-[11.5px] font-normal text-muted-foreground">{hint}</small>}
          <ChevronDown
            className={`h-[15px] w-[15px] shrink-0 text-muted-foreground transition-transform duration-200 group-hover:text-foreground ${hint ? "" : "ml-auto"} ${
              isOpen ? "rotate-180" : ""
            }`}
          />
        </button>
        {isOpen && <div className="mt-2.5 space-y-3">{children}</div>}
      </div>
    );
  }

  return (
    // p-5 与 FieldGroup 一致：内边距是「不紧凑」最直接的来源
    <div className="glass-panel rounded-2xl p-4 sm:p-5">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        className="group flex w-full items-center justify-between gap-2"
      >
        <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/70 transition-colors group-hover:text-muted-foreground">
          {Icon && <Icon className="h-3 w-3" />}
          {title}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {/* 字段间距 20px。原先是 16px，配合 16px 的内边距，整块看起来是压实的 */}
      {isOpen && <div className="mt-4 space-y-5">{children}</div>}
    </div>
  );
}
