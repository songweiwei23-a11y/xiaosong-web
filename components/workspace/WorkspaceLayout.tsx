"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { BannerSlotContext, InFormCardContext } from "./workspaceContext";

/**
 * 工作区的骨架：上面通栏横幅，下面左表单卡 + 右结果栏。
 *
 * 2026-11-23 界面还原阶段 4（方案一「紫幕舞台」设计稿 T2）：
 * - 横幅通栏：原来 PageHeader 写在左栏里只有 470px 宽，流水线挤成两行；
 *   现在这里留一个横幅位，PageHeader 自己挂上来（workspaceContext），各页面不用改。
 * - 左栏是一整张「填写条件」白卡（430px）：头部标题 + 「已带入 N 项」，中间可滚动，
 *   底部 footer 是吸底的生成区（GenerateFooter）。卡里的 CollapsibleSection 变编号分段、
 *   Field 变标签在上（InFormCardContext）。
 * - 右栏放结果，电脑上两栏各自滚动，横幅不动。
 *
 * 【手机】上下排、整页一起滚（不要里外两层滚动：表单一长，结果栏会被压成 0 高）。
 * 结果接在表单下面（生成时 ResultPanel 会自己滚过去，见 id="workspace-result"）。
 */
export function WorkspaceLayout({
  sidebar,
  children,
  footer,
  formTitle = "填写条件",
  formNote,
}: {
  sidebar: React.ReactNode;
  children: React.ReactNode;
  /** 表单卡底部吸底区，放生成按钮（GenerateFooter） */
  footer?: React.ReactNode;
  formTitle?: string;
  /** 表单卡右上角紫色小字，如「已从账号档案带入 6 项」 */
  formNote?: React.ReactNode;
}) {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);

  return (
    <BannerSlotContext.Provider value={slot}>
      <div className="flex flex-col gap-4 px-4 py-5 sm:px-6 lg:h-full lg:gap-[18px] lg:px-7 lg:py-[22px]">
        <div ref={setSlot} className="shrink-0 empty:hidden" />

        <div className="flex flex-col gap-4 lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[430px_minmax(0,1fr)] lg:gap-[18px]">
          <aside aria-label={formTitle} className="kw-form glass-panel flex flex-col rounded-[20px] lg:min-h-0 lg:overflow-hidden">
            <div className="flex shrink-0 items-center gap-2 border-b border-border px-5 pb-3 pt-4">
              <h2 className="text-[15px] font-semibold text-foreground">{formTitle}</h2>
              {formNote && (
                <span className="ml-auto flex items-center gap-1 text-[11.5px] text-primary">
                  <Sparkles className="h-[13px] w-[13px]" aria-hidden />
                  {formNote}
                </span>
              )}
            </div>
            <InFormCardContext.Provider value={true}>
              <div className="kw-form-body flex flex-1 flex-col gap-3.5 px-5 py-4 lg:overflow-y-auto">{sidebar}</div>
            </InFormCardContext.Provider>
            {footer}
          </aside>

          {/* 右栏留 1 圈内边距：选中卡片的光晕、聚焦环不被滚动容器裁掉 */}
          <main id="workspace-result" className="min-w-0 scroll-mt-4 lg:-m-1 lg:min-h-0 lg:overflow-y-auto lg:p-1">
            <div className="space-y-4">{children}</div>
          </main>
        </div>
      </div>
    </BannerSlotContext.Provider>
  );
}
