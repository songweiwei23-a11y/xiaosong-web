"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { notify } from "@/components/ui/feedback";
import { setSharedPicks } from "@/components/workspace/resultSlots";
import { defaultPickIds, selectionBody, type CreationItems } from "@/lib/creation-items";
import { selectedCreationContext } from "@/lib/creation-selection";
import { buildCreationHandoff, type CreationContext, type CreationTarget } from "@/lib/creation-flow";
import { openCreation } from "@/lib/creation-session";
import { draftFromItem, saveToLibrary } from "@/lib/library";
import { getActiveProfileId } from "@/lib/active-profile";
import { isNetworkError, NETWORK_ERROR_HINT } from "@/lib/api-error";
import { workIdFromUrl } from "@/lib/resume";

/**
 * 结果卡的勾选、收藏、带去下一步（2026-11-23 界面还原阶段 4）。
 *
 * 和底部「继续创作」（CreationLinks）同一套：同样用 lib/creation-items 拆条、同样的交接（lib/creation-flow），
 * 勾选通过 resultSlots 共享——卡片上勾一次，继续创作就带勾中的几条。
 * 换了一批结果（parts 变了）勾选回到默认，不在 effect 里重置（免得多渲染一轮）。
 */
export function usePickFlow({ view, parts, source, noun, context, partial }: {
  view: string;
  parts: CreationItems | null | undefined;
  /** 板块（CREATION_SOURCES 的键），收藏归类和交接都按它 */
  source: string;
  /** 「选题」「标题」「方向」，提示语用 */
  noun: string;
  context?: CreationContext;
  /** 只改其中一部分（标题页带标题去改脚本）：和 CreationLinks 的 partialEdit 同一个意思 */
  partial?: "title" | "growth";
}) {
  const router = useRouter();
  const defaultPicked = useMemo(() => new Set(parts ? defaultPickIds(parts) : []), [parts]);
  const [state, setState] = useState<{ of: CreationItems | null | undefined; ids: Set<string> }>({ of: parts, ids: defaultPicked });
  const picked = state.of === parts ? state.ids : defaultPicked;
  const update = (fn: (cur: Set<string>) => Set<string>) =>
    setState((s) => ({ of: parts, ids: fn(s.of === parts ? s.ids : defaultPicked) }));
  const [busy, setBusy] = useState(false);
  const [fav, setFav] = useState(false);

  useEffect(() => {
    if (!parts) return;
    setSharedPicks(view, picked);
    return () => setSharedPicks(view, null);
  }, [view, picked, parts]);

  const total = parts?.items.length ?? 0;
  const allPicked = total > 0 && picked.size === total;

  const toggle = (id: string, on: boolean) => update((cur) => {
    const next = new Set(cur);
    if (on) next.add(id); else next.delete(id);
    return next;
  });
  const toggleAll = () => update(() => (allPicked ? new Set<string>() : new Set(parts?.items.map((it) => it.id) ?? [])));

  const favorite = async (ids: string[]) => {
    if (!parts || fav) return;
    if (!ids.length) { notify(`先勾选要收藏的${noun}`, "error"); return; }
    const label = context?.from || source;
    const drafts = parts.items.filter((it) => ids.includes(it.id)).map((it) => draftFromItem(it, source, label));
    setFav(true);
    try {
      const r = await saveToLibrary(drafts.map((d) => ({ ...d, creationContext: selectedCreationContext(context, d.content, d.title, [], partial) })), getActiveProfileId());
      notify(r.saved ? `已收藏 ${r.saved} 条到素材库${r.duplicated ? `（另有 ${r.duplicated} 条之前就收藏过）` : ""}` : `这些${noun}之前就收藏过了`);
    } catch (e) {
      notify(isNetworkError(e) ? NETWORK_ERROR_HINT : (e as Error).message, "error");
    } finally {
      setFav(false);
    }
  };

  const carry = async (target: CreationTarget) => {
    if (!parts || busy) return;
    if (picked.size === 0) { notify(`先勾选要带走的${noun}`, "error"); return; }
    let body = view;
    let ctx = context;
    if (!allPicked) {
      const s = selectionBody(parts, picked);
      body = s.body;
      ctx = selectedCreationContext(context, s.body, s.title, s.topicOptions, partial);
    }
    setBusy(true);
    try {
      await openCreation(buildCreationHandoff(source, target, body, { ...ctx, workId: ctx?.workId || workIdFromUrl() || undefined }), (url) => router.push(url));
    } catch (e) {
      notify((e as Error).message || "创作需求未保存，请重试", "error");
      setBusy(false);
    }
  };

  return { picked, allPicked, toggle, toggleAll, favorite, carry, busy, fav, total };
}
