"use client";

import { createContext, useContext, useEffect, useSyncExternalStore } from "react";

/**
 * 创作工作区的共用小管道（界面还原阶段 4，2026-11-23）。
 *
 * 设计稿里页头横幅横跨左右两栏、左栏是一整张「填写条件」白卡。十几个页面都把 <PageHeader>
 * 写在左栏里，一页页去挪太散，所以由 WorkspaceLayout 统一接管：
 *
 * 1. 横幅位：WorkspaceLayout 在两栏上方留一个空位，PageHeader 发现自己在工作区里，
 *    就用 portal 挂到那个位置去——各页面的写法不用动。
 * 2. 表单卡标记：在左栏白卡里的 CollapsibleSection / Field 换成设计稿的样子
 *    （编号分段、标签在上）；别处（档案页等）用到它们时仍是原样。
 * 3. 历史面板登记：HistoryPanel 把标题和条数报上来，横幅右侧就能放「历史选题 · n」按钮，
 *    点一下滚到历史面板并展开。
 */

/** undefined = 不在工作区里；null = 在工作区里但横幅位还没挂好 */
export const BannerSlotContext = createContext<HTMLElement | null | undefined>(undefined);
export const InFormCardContext = createContext(false);

export function useBannerSlot() {
  return useContext(BannerSlotContext);
}

export function useInFormCard() {
  return useContext(InFormCardContext);
}

// ---- 历史面板登记 ----

export interface HistoryInfo { title: string; count: number }

let history: HistoryInfo | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

/** HistoryPanel 调：有记录时登记，卸载或清空时撤掉 */
export function useRegisterHistory(info: HistoryInfo | null) {
  const title = info?.title ?? "";
  const count = info?.count ?? 0;
  useEffect(() => {
    if (!count) return;
    history = { title, count };
    emit();
    return () => {
      history = null;
      emit();
    };
  }, [title, count]);
}

export function useHistoryInfo(): HistoryInfo | null {
  return useSyncExternalStore(subscribe, () => history, () => null);
}

export const OPEN_HISTORY_EVENT = "kaiwu:open-history";
export const HISTORY_ANCHOR = "workspace-history";

/** 横幅上的「历史」按钮：通知历史面板展开，再滚过去 */
export function openHistoryPanel() {
  window.dispatchEvent(new Event(OPEN_HISTORY_EVENT));
  requestAnimationFrame(() => {
    document.getElementById(HISTORY_ANCHOR)?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}
