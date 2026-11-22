"use client";

import { Sidebar, SidebarProvider, useSidebar } from "@/components/dashboard/Sidebar";
import { UserProfile } from "@/components/auth/UserProfile";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { AmbientPill } from "@/components/ambient/AmbientPill";
import { UpgradePrompt } from "@/components/upgrade/UpgradePrompt";
import { Menu } from "lucide-react";
import { Suspense } from 'react';
import { TopBarSlotProvider, TopBarSlotTarget } from '@/components/dashboard/TopBarSlot';
import { InProgressStrip } from '@/components/dashboard/InProgressStrip';
import { GuideChip } from '@/components/guide/GuideChip';
import { AssistantWidget } from '@/components/assistant/AssistantWidget';
import { FloatingAssistantSmart } from '@/components/assistant/FloatingAssistant';
import { AssistantOnboarding } from '@/components/assistant/AssistantOnboarding';
import { SmartAssistantPrompt } from '@/components/assistant/SmartAssistantPrompt';
import { ProactiveSuggestions } from '@/components/assistant/ProactiveSuggestions';
import { CreationRestoreGate } from '@/components/workspace/CreationRestoreGate';
import { ConnectionKeepAlive } from '@/components/dashboard/ConnectionKeepAlive';
import { PresenceBeat } from '@/components/dashboard/PresenceBeat';
import { UnsavedResultsNotice } from '@/components/workspace/UnsavedResultsNotice';
import { FoundationSetup } from '@/components/foundation/FoundationSetup';
import { SearchPalette } from '@/components/shell/SearchPalette';
import { GenerationChip, TodoBell } from '@/components/shell/TopBarItems';

function TopBar() {
  const { toggle } = useSidebar();
  return (
    // 真玻璃：常驻；电脑上一行 72px，手机上「进行中」换到第二行，顶栏随之变高
    <div className="glass sticky top-0 z-20 flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-x-0 border-t-0 px-3 py-2.5 sm:gap-x-4 sm:px-4 md:h-[72px] md:flex-nowrap md:justify-start md:px-8 md:py-0">
      <button
        type="button"
        onClick={toggle}
        className="md:hidden rounded-lg p-2 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
        aria-label="打开菜单"
      >
        <Menu className="h-5 w-5" />
      </button>
      {/* 顶栏搜索（2026-11-23 方案一）：Ctrl/⌘+K，搜自己的作品、素材、历史；手机上不占位 */}
      <SearchPalette />
      {/* 中间空位：自由对话页把标题行放在这里（components/dashboard/TopBarSlot），别的页面空着 */}
      <TopBarSlotTarget />
      {/* 新手引导小条：顶栏一行说清现在的阶段和下一步；取不到数据时不占位 */}
      <GuideChip className="order-last basis-full md:order-none md:basis-auto md:max-w-[300px] md:shrink-0" />
      {/* 有生成任务在跑时显示，点了回到那个板块 */}
      <GenerationChip />
      {/*
        进行中作品轮播：电脑上不再放在顶栏（方案一稿的顶栏是 搜索 · 引导 · 生成中 · 图标钮），
        进行中的作品在侧边栏「创作进度」的数字、首页大横幅和创作进度页里都能看到；手机上仍在第二行。
      */}
      <InProgressStrip className="order-last basis-full md:hidden" />
      <div className="ml-auto flex min-w-0 items-center gap-1.5 sm:gap-2.5">
        <AmbientPill />
        <ThemeToggle />
        <TodoBell />
        <UserProfile />
      </div>
    </div>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SidebarProvider>
      <TopBarSlotProvider>
      {/*
        容器必须保持透明。这里原本是 bg-background 实色，会把
        AmbientBackground 的光晕整个盖住——玻璃组件下面没有颜色可透，
        质感就无从谈起。背景由全站的氛围层统一提供。
      */}
      <div className="flex h-screen h-dvh overflow-hidden text-foreground">
        <Sidebar />
        <div className="flex flex-1 flex-col min-w-0">
          <TopBar />
          <main className="flex-1 overflow-y-auto">
            <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">正在恢复创作…</p>}><CreationRestoreGate>{children}</CreationRestoreGate></Suspense>
          </main>
          {/* 全站付费引导：任何板块额度用完 / 快用完都由它接（见 lib/upgrade） */}
          <UpgradePrompt />
          {/* 生成结果没保存进历史：顶部/底部提示重试、复制、丢弃（见 lib/unsaved-results） */}
          <UnsavedResultsNotice />
          {/* 先打好地基：建档后一键生成账号定位、创作简报（和行业建议），后台运行（见 lib/foundation-job） */}
          <FoundationSetup />
          {/* 开物助理：右下角一直在，告诉它遇到什么事，它自己查、自己判断，结果回到窗口里（见 lib/assistant） */}
          <AssistantWidget />
          {/* 新用户引导：首次登录时介绍助理功能 */}
          <AssistantOnboarding />
          {/* 悬浮助手：每个页面右下角的助手按钮，智能提示 */}
          <FloatingAssistantSmart />
          {/* 智能提示：用户停留时主动弹出帮助 */}
          <SmartAssistantPrompt />
          {/* 主动建议：根据用户状态智能推荐下一步 */}
          <ProactiveSuggestions />
          {/* 连接保活：闲几分钟后线路掐掉空闲连接，再点保存、带去下一步就发不出去 */}
          <ConnectionKeepAlive />
          {/* 在线心跳：后台「实时监控」里的在线人数靠它（见 lib/presence） */}
          <PresenceBeat />
        </div>
      </div>
      </TopBarSlotProvider>
    </SidebarProvider>
  );
}
