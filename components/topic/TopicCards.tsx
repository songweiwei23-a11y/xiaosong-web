"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Bookmark, ChevronDown, ChevronRight, FileText, Loader2, Sparkles, Type } from "lucide-react";
import { Markdown } from "@/components/markdown";
import { notify } from "@/components/ui/feedback";
import { WordDownloadButton } from "@/components/ui/WordDownloadButton";
import { IconAction, PickCard } from "@/components/kit";
import { useResultToolbarSlot, setSharedPicks } from "@/components/workspace/resultSlots";
import { useTopicDups, type TopicStage } from "@/components/workspace/TopicList";
import { splitCreationItems, defaultPickIds, selectionBody, type CreationItems } from "@/lib/creation-items";
import { selectedCreationContext } from "@/lib/creation-selection";
import { buildCreationHandoff, type CreationContext } from "@/lib/creation-flow";
import { openCreation } from "@/lib/creation-session";
import { draftFromItem, saveToLibrary } from "@/lib/library";
import { getActiveProfileId } from "@/lib/active-profile";
import { isNetworkError, NETWORK_ERROR_HINT } from "@/lib/api-error";
import { nextStage, workIdFromUrl, workStageUrl } from "@/lib/resume";
import { topicKey } from "@/lib/topic-library";
import { parseTopicCard, type TopicCardFields } from "@/lib/topic-card";
import type { Work } from "@/lib/works";

/**
 * 选题卡（界面还原阶段 4，2026-11-23，设计稿 T2）：一批选题一条一张卡。
 *
 * 每张卡：勾选框、01 序号、标题、标签（目的类型 / 打法 / 爆款元素）、四格要点（目的 / 开头 / 结构 / 结尾）、
 * 右侧收藏 / 写脚本 / 设计开篇 / 起标题；「展开全文」看这一条的完整正文——卡片只是摘要，原文一个字不丢。
 *
 * 结果区工具条（ResultPanel 标题行）挂上「已选 N 条 · 全选 · 收藏 · 带 N 条去写脚本」。
 * 勾选和底部「继续创作」共用（resultSlots），只勾一次。
 *
 * 拆不出来的那批（parseTopicCards 返回 null）不用这个组件，结果区照旧显示 Markdown（第七节第 7 条拍板）。
 */

export interface TopicCardData { id: string; title: string; fields: TopicCardFields }

const cache = new Map<string, { parts: CreationItems; cards: TopicCardData[] } | null>();

/** 纯函数：这份结果能不能拆成选题卡。一半以上认得出四格才用卡片 */
export function parseTopicCards(view: string): { parts: CreationItems; cards: TopicCardData[] } | null {
  if (cache.has(view)) return cache.get(view)!;
  const parts = splitCreationItems(view);
  const topics = parts.items.filter((it) => it.kind === "topic");
  let out: { parts: CreationItems; cards: TopicCardData[] } | null = null;
  if (topics.length > 0 && topics.length === parts.items.length) {
    const cards = topics.map((it) => ({ id: it.id, title: it.topic || it.label, fields: parseTopicCard(it.body) }));
    const ok = cards.filter((c) => c.fields).length;
    if (ok >= Math.ceil(cards.length / 2)) {
      out = {
        parts,
        cards: cards.map((c) => ({ ...c, fields: c.fields ?? { role: null, tactic: null, elements: [], purpose: null, hook: null, structure: null, ending: null } })),
      };
    }
  }
  if (cache.size > 20) cache.clear();
  cache.set(view, out);
  return out;
}

const STAGE_ACTIONS: { stage: TopicStage; label: string; icon: typeof FileText }[] = [
  { stage: "脚本生成", label: "写脚本", icon: FileText },
  { stage: "开篇钩子", label: "设计开篇", icon: Sparkles },
  { stage: "标题封面", label: "起标题", icon: Type },
];

export function TopicCards({ view, works, dupCheck, context, onAction }: {
  view: string;
  works: Work[];
  dupCheck: string | null;
  context?: CreationContext;
  /** 单条送去下一个板块（建作品再跳，同 TopicList） */
  onAction: (title: string, stage: TopicStage) => Promise<void>;
}) {
  const router = useRouter();
  const parsed = useMemo(() => parseTopicCards(view), [view]);
  const parts = parsed?.parts;
  const cards = useMemo(() => parsed?.cards ?? [], [parsed]);
  /*
   * 勾选和展开都跟着「这一批」走：换了一批结果（parts 变了），回到默认（全选、都收起）。
   * 记下是哪一批的状态，渲染时对不上就用默认值——不在 effect 里重置，免得多渲染一轮。
   */
  const defaultPicked = useMemo(() => new Set(parts ? defaultPickIds(parts) : []), [parts]);
  const [pickState, setPickState] = useState<{ of: CreationItems | undefined; ids: Set<string> }>({ of: parts, ids: defaultPicked });
  const picked = pickState.of === parts ? pickState.ids : defaultPicked;
  const setPicked = (fn: (cur: Set<string>) => Set<string>) =>
    setPickState((s) => ({ of: parts, ids: fn(s.of === parts ? s.ids : defaultPicked) }));
  const [openState, setOpenState] = useState<{ of: CreationItems | undefined; ids: Set<string> }>({ of: parts, ids: new Set() });
  const open = openState.of === parts ? openState.ids : new Set<string>();
  const setOpen = (fn: (cur: Set<string>) => Set<string>) =>
    setOpenState((s) => ({ of: parts, ids: fn(s.of === parts ? s.ids : new Set()) }));
  const [busy, setBusy] = useState<string | null>(null);
  const [fav, setFav] = useState<"idle" | "saving">("idle");
  const slot = useResultToolbarSlot();
  const dups = useTopicDups(cards.map((c) => c.title), dupCheck);

  // 勾选告诉底部「继续创作」（只勾一次）
  useEffect(() => {
    setSharedPicks(view, picked);
    return () => setSharedPicks(view, null);
  }, [view, picked]);

  if (!parsed || !parts) return null;

  const dupOf = new Map(dups.map((d) => [d.title, d]));
  const byTitle = new Map(works.filter((w) => !w.is_done).map((w) => [topicKey(w.title), w]));
  const allPicked = picked.size === cards.length;
  const toggle = (id: string, on: boolean) => setPicked((cur) => {
    const next = new Set(cur);
    if (on) next.add(id); else next.delete(id);
    return next;
  });

  const favorite = async (ids: string[]) => {
    if (fav !== "idle") return;
    if (!ids.length) { notify("先勾选要收藏的选题", "error"); return; }
    const label = context?.from || "选题策划";
    const drafts = parts.items.filter((it) => ids.includes(it.id)).map((it) => draftFromItem(it, "topic", label));
    setFav("saving");
    try {
      const r = await saveToLibrary(drafts.map((d) => ({ ...d, creationContext: selectedCreationContext(context, d.content, d.title, [], undefined) })), getActiveProfileId());
      notify(r.saved ? `已收藏 ${r.saved} 条到素材库${r.duplicated ? `（另有 ${r.duplicated} 条之前就收藏过）` : ""}` : "这些选题之前就收藏过了");
    } catch (e) {
      notify(isNetworkError(e) ? NETWORK_ERROR_HINT : (e as Error).message, "error");
    } finally {
      setFav("idle");
    }
  };

  // 带勾中的几条去写脚本：和底部「继续创作 → 脚本生成」同一套交接（lib/creation-flow）
  const toScript = async () => {
    if (busy) return;
    if (picked.size === 0) { notify("先勾选要带走的选题", "error"); return; }
    let body = view;
    let ctx = context;
    if (!allPicked) {
      const s = selectionBody(parts, picked);
      body = s.body;
      ctx = selectedCreationContext(context, s.body, s.title, s.topicOptions, undefined);
    } else {
      const topics = cards.map((c) => c.title);
      ctx = { ...context, topicOptions: context?.topicOptions?.length ? context.topicOptions : topics };
    }
    setBusy("toolbar");
    try {
      await openCreation(buildCreationHandoff("topic", "script", body, { ...ctx, workId: ctx?.workId || workIdFromUrl() || undefined }), (url) => router.push(url));
    } catch (e) {
      notify((e as Error).message || "创作需求未保存，请重试", "error");
      setBusy(null);
    }
  };

  const meta = <span className="text-[12px] text-muted-foreground">{cards.length} 条 · 已选 {picked.size} 条</span>;
  const toolbar = (
    <>
      <button
        type="button"
        onClick={() => setPicked(() => (allPicked ? new Set<string>() : new Set(cards.map((c) => c.id))))}
        className="inline-flex h-[34px] items-center rounded-[10px] border border-border bg-card/80 px-3 text-[12.5px] text-foreground hover:border-primary/40"
      >
        {allPicked ? "全不选" : "全选"}
      </button>
      <button
        type="button"
        onClick={() => void favorite([...picked])}
        disabled={fav !== "idle"}
        className="inline-flex h-[34px] items-center gap-1.5 rounded-[10px] border border-border bg-card/80 px-3 text-[12.5px] text-foreground hover:border-primary/40 disabled:opacity-60"
      >
        <Bookmark className="h-3.5 w-3.5" aria-hidden />
        {fav === "saving" ? "收藏中…" : "收藏"}
      </button>
      <button
        type="button"
        onClick={() => void toScript()}
        disabled={busy !== null || picked.size === 0}
        className="btn-brand inline-flex h-9 items-center gap-1.5 rounded-[11px] px-4 text-[13px] font-bold disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy === "toolbar" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
        带 {picked.size} 条去写脚本
        <ChevronRight className="h-3.5 w-3.5" aria-hidden />
      </button>
    </>
  );

  return (
    <div className="space-y-3">
      {slot.meta && createPortal(meta, slot.meta)}
      {slot.actions ? createPortal(toolbar, slot.actions) : <div className="flex flex-wrap items-center gap-2">{meta}<span className="ml-auto" />{toolbar}</div>}

      {cards.map((c, i) => {
        const f = c.fields;
        const item = parts.items.find((it) => it.id === c.id)!;
        const work = byTitle.get(topicKey(c.title));
        const next = work ? nextStage(work.stages) : null;
        const dup = dupOf.get(c.title);
        const isOpen = open.has(c.id);
        const tags = [
          ...(f.role ? [{ text: f.role, primary: true }] : []),
          ...(f.tactic ? [{ text: f.tactic }] : []),
          ...f.elements.map((e) => ({ text: e })),
        ];
        const cells = [
          { label: "目的", text: f.purpose },
          { label: "开头", text: f.hook },
          { label: "结构", text: f.structure },
          { label: "结尾", text: f.ending },
        ].filter((x): x is { label: string; text: string } => !!x.text)
          .map((x) => ({ label: x.label, text: <span className="line-clamp-3">{x.text}</span> }));
        return (
          <PickCard
            key={c.id}
            no={String(i + 1).padStart(2, "0")}
            title={c.title}
            tags={tags}
            cells={cells}
            checked={picked.has(c.id)}
            onCheck={(v) => toggle(c.id, v)}
            actions={
              <>
                <IconAction icon={Bookmark} label="收藏这一条" onClick={() => void favorite([c.id])} />
                {STAGE_ACTIONS.map((a) => (
                  <IconAction
                    key={a.stage}
                    icon={busy === `${c.id}|${a.stage}` ? Loader2 : a.icon}
                    label={`这一条去${a.label}`}
                    onClick={async () => {
                      if (busy) return;
                      setBusy(`${c.id}|${a.stage}`);
                      try { await onAction(c.title, a.stage); } finally { setBusy(null); }
                    }}
                  />
                ))}
              </>
            }
          >
            {(work || dup) && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11.5px]">
                {work && (
                  <Link href={workStageUrl(work.id, next ?? "标题封面")} title="这条已经在做了，接着上次的进度" className="inline-flex items-center gap-1 rounded-lg bg-primary/12 px-2 py-1 font-medium text-primary hover:bg-primary/20">
                    已在做{next ? ` · 下一步${next}` : ""}<ArrowRight className="h-3 w-3" aria-hidden />
                  </Link>
                )}
                {dup && <span className="text-amber-600 dark:text-amber-400">和{dup.status}的《{dup.like}》很像{dup.why ? `：${dup.why}` : ""}（换不换你定）</span>}
              </div>
            )}
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpen((cur) => { const n = new Set(cur); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })}
              className="mt-2.5 inline-flex items-center gap-1 text-[12px] text-primary hover:underline"
            >
              {isOpen ? "收起全文" : "展开全文"}
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden />
            </button>
            {isOpen && (
              <div className="kw-doc prose prose-slate mt-2 max-w-none border-t border-dashed border-border pt-3 dark:prose-invert prose-p:text-[13.5px] prose-li:text-[13.5px]">
                <Markdown>{item.body.replace(/^\s*#{1,4}[^\n]*\n/, "")}</Markdown>
                {/* 产出内容都能下载 Word（2026-11-02 产品方）：这里下载的是这一条选题 */}
                <div className="not-prose mt-2">
                  <WordDownloadButton content={item.body} board="选题策划" label="这一条下载 Word" />
                </div>
              </div>
            )}
          </PickCard>
        );
      })}
    </div>
  );
}
