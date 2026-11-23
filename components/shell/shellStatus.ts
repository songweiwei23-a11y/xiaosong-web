"use client";

import { useEffect, useSyncExternalStore } from "react";
import { listWorks, listWorksPage, workGroupCounts, type Work } from "@/lib/works";
import { getActiveProfileId, onActiveProfileChange } from "@/lib/active-profile";
import { onProgressChanged } from "@/lib/progress-events";
import { DEFAULT_PROFILE_SCOPE } from "@/lib/profile-history";
import { ACTIVE_GENERATION_STATUSES } from "@/lib/generation-scope";

/**
 * 外壳（侧边栏、顶栏、铃铛）和首页共用的一份状态（界面还原阶段 2，2026-11-23）。
 *
 * 侧边栏的计数和「生成中」、顶栏的生成胶囊、铃铛里的「要你处理」要的数据大量重叠，
 * 各自去取会同一屏发好几遍同样的请求。这里取一次、存在模块里，谁用谁订阅。
 * 每分钟刷一次（只在标签页可见时）；切回标签页、切档案、作品有变化时马上刷。
 * 任何一项取不到就是 null，界面上那一块不显示，不当成 0。
 */

export interface ActiveTask {
  id: string;
  task_type: string;
  status: string;
  stage: string;
  created_at: string;
}

export interface Tightest { featureName: string; used: number; total: number; remaining: number; percentage: number }

export interface QuotaFeature { feature: string; featureName: string; used: number; total: number; remaining: number }

export interface ShellStatus {
  loaded: boolean;
  quota: {
    planName: string;
    monthUsed: number;
    tightest: Tightest | null;
    /** 分功能制下每个功能的剩余（总量制、不限量时为 null）；页头横幅的「本期还剩 n 次」用 */
    features: QuotaFeature[] | null;
    /** 总量制的上限（0 = 不限量或分功能制）和已用 */
    totalLimit: number;
    totalUsed: number;
  } | null;
  account: { planName: string; daysLeft: number | null; permanent: boolean } | null;
  /** 还没做完的作品，最近的在前 */
  works: Work[] | null;
  counts: { active: number; toShoot: number; published: number } | null;
  /** 已发布的（给「待录数据」） */
  published: Work[] | null;
  libraryCount: number | null;
  tasks: ActiveTask[] | null;
}

const EMPTY: ShellStatus = {
  loaded: false, quota: null, account: null, works: null, counts: null, published: null, libraryCount: null, tasks: null,
};

let state: ShellStatus = EMPTY;
const listeners = new Set<() => void>();
let inflight: Promise<void> | null = null;

function emit(next: ShellStatus) {
  state = next;
  listeners.forEach((l) => l());
}

async function json<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

async function safe<T>(p: Promise<T>): Promise<T | null> {
  try { return await p; } catch { return null; }
}

/** 重新取一遍。同时多次调用只发一轮 */
/**
 * 某个功能本期还剩几次（页头横幅用）。
 * 分功能制按该功能算；总量制是一个池子，按总数算；不限量或这个功能不计次返回 null（不显示）。
 */
export function remainingFor(quota: ShellStatus["quota"], feature: string | null): number | null {
  if (!quota || !feature) return null;
  if (quota.features) {
    const row = quota.features.find((f) => f.feature === feature);
    return row ? row.remaining : null;
  }
  if (quota.totalLimit > 0) return Math.max(0, quota.totalLimit - quota.totalUsed);
  return null;
}

export function refreshShellStatus(): Promise<void> {
  if (inflight) return inflight;
  inflight = (async () => {
    const pid = getActiveProfileId() || DEFAULT_PROFILE_SCOPE;
    const [quota, account, works, counts, published, library, tasks] = await Promise.all([
      json<{ planName?: string; monthUsed?: number; totalUsed?: number; totalLimit?: number; tightest?: Tightest | null; features?: QuotaFeature[] }>("/api/quota/check"),
      json<{ planName?: string; daysLeft?: number | null; permanent?: boolean }>("/api/account"),
      safe(listWorks(10)),
      safe(workGroupCounts()),
      safe(listWorksPage({ group: "published", limit: 20 })),
      json<{ counts?: { all?: number } }>(`/api/library?limit=1&profileId=${encodeURIComponent(pid)}`),
      json<{ tasks?: ActiveTask[] }>("/api/generation-tasks/active"),
    ]);
    emit({
      loaded: true,
      quota: quota
        ? {
            planName: quota.planName || "免费版",
            monthUsed: quota.monthUsed ?? quota.totalUsed ?? 0,
            tightest: quota.tightest ?? null,
            features: Array.isArray(quota.features) ? quota.features : null,
            totalLimit: quota.totalLimit ?? 0,
            totalUsed: quota.totalUsed ?? 0,
          }
        : null,
      account: account ? { planName: account.planName || "免费版", daysLeft: account.daysLeft ?? null, permanent: !!account.permanent } : null,
      works: works ? works.filter((w) => !w.is_done) : null,
      counts: counts ? { active: counts.active ?? 0, toShoot: counts.toShoot ?? 0, published: counts.published ?? 0 } : null,
      published: published ?? null,
      libraryCount: typeof library?.counts?.all === "number" ? library.counts.all : null,
      tasks: Array.isArray(tasks?.tasks) ? tasks!.tasks : null,
    });
  })().finally(() => { inflight = null; });
  return inflight;
}

let wired = false;
function wire() {
  if (wired || typeof window === "undefined") return;
  wired = true;
  const onVisible = () => { if (document.visibilityState === "visible") void refreshShellStatus(); };
  window.setInterval(onVisible, 60_000);
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", onVisible);
  onProgressChanged(() => void refreshShellStatus());
  onActiveProfileChange(() => void refreshShellStatus());
  void refreshShellStatus();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

export function useShellStatus(): ShellStatus {
  useEffect(() => { wire(); }, []);
  return useSyncExternalStore(subscribe, () => state, () => EMPTY);
}

/** 「脚本生成#xxx」这类带范围的任务类型，取前面的板块名 */
export function taskBoard(taskType: string): string {
  return taskType.split("#")[0];
}

/** 还在跑的（其余是被打断、内容已保住的） */
export const RUNNING = new Set<string>(ACTIVE_GENERATION_STATUSES);
