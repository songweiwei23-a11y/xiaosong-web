"use client";

import { createContext, useContext, useSyncExternalStore } from "react";

/**
 * 结果区的两个小管道（界面还原阶段 4，2026-11-23，设计稿 T2 的结果工具条和选题卡）。
 *
 * 1. 工具条位：ResultPanel 的标题行里留一格，结果卡（如选题卡）把「已选 N 条 · 全选 · 收藏 · 带去写脚本」挂上去，
 *    和标题排在同一张工具条卡里。没有结果卡的板块，这一格是空的。
 * 2. 勾选共享：选题卡上勾了哪几条，底部「继续创作」就带哪几条——只勾一次，不在底下再列一遍勾选框。
 *    按结果正文对上：换了一批结果，旧的勾选自动不算。
 */

export interface ToolbarSlots { meta: HTMLElement | null; actions: HTMLElement | null }
export const ResultToolbarSlotContext = createContext<ToolbarSlots>({ meta: null, actions: null });

export function useResultToolbarSlot() {
  return useContext(ResultToolbarSlotContext);
}

let picks: { body: string; ids: Set<string> } | null = null;
const listeners = new Set<() => void>();

function subscribe(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

export function setSharedPicks(body: string, ids: Set<string> | null) {
  picks = ids ? { body, ids } : picks?.body === body ? null : picks;
  listeners.forEach((l) => l());
}

/** 这份正文上有没有结果卡在管勾选；有就返回勾中的编号，没有返回 null */
export function useSharedPicks(body: string): Set<string> | null {
  const snap = useSyncExternalStore(subscribe, () => picks, () => null);
  return snap && snap.body === body ? snap.ids : null;
}
