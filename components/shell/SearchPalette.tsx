"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bookmark, History, ListChecks, Search, type LucideIcon } from "lucide-react";
import { listWorks, type Work } from "@/lib/works";
import { nextStage, workStageUrl, historyOpenUrl } from "@/lib/resume";
import { extractTitle, splitQualityReport, formatRelativeTime } from "@/lib/script-result-utils";
import { getActiveProfileId } from "@/lib/active-profile";
import { DEFAULT_PROFILE_SCOPE, profileHistoryQuery } from "@/lib/profile-history";
import { IconTile, type Tone } from "@/components/kit";

/**
 * 顶栏搜索（界面还原计划第七节第 3 条，2026-11-23 拍板）：Ctrl/⌘+K 打开，
 * 只搜自己的作品、素材库、历史记录，纯前端调现有列表接口，不加后台。
 *
 * 作品和历史一打开就各取一批（作品 60 条、历史 50 条）在本地按标题筛；
 * 素材库条数多、有正文，交给它自己的 q 参数在服务端搜。
 */

interface Hit { key: string; group: "作品" | "素材库" | "历史记录"; icon: LucideIcon; tone: Tone; title: string; meta: string; href: string }

const LIMIT_PER_GROUP = 5;

export function SearchPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [works, setWorks] = useState<Work[] | null>(null);
  const [history, setHistory] = useState<{ id: string; title: string; taskType: string; at: string; href: string }[] | null>(null);
  const [library, setLibrary] = useState<Hit[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // Ctrl/⌘+K 打开；Esc 关
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen(true); }
      else if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 点外面关
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    inputRef.current?.focus();
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // 打开时取作品和历史（每次打开都取新的）
  useEffect(() => {
    if (!open) return;
    let off = false;
    listWorks(60).then((w) => { if (!off) setWorks(w); }).catch(() => { if (!off) setWorks([]); });
    fetch(`/api/script-history?taskType=all&limit=50${profileHistoryQuery(getActiveProfileId())}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: unknown) => {
        if (off || !Array.isArray(rows)) return;
        setHistory(rows.map((x: { id: string; result?: string; task_type?: string; work_id?: string | null; created_at: string }) => ({
          id: x.id,
          title: extractTitle(splitQualityReport(x.result || "").body),
          taskType: x.task_type || "",
          at: x.created_at,
          href: historyOpenUrl(x),
        })));
      })
      .catch(() => { if (!off) setHistory([]); });
    return () => { off = true; };
  }, [open]);

  // 素材库：服务端搜，输入停 250ms 再发
  useEffect(() => {
    const text = q.trim();
    if (!open || !text) return;
    const timer = window.setTimeout(() => {
      const pid = getActiveProfileId() || DEFAULT_PROFILE_SCOPE;
      fetch(`/api/library?limit=${LIMIT_PER_GROUP}&q=${encodeURIComponent(text)}&profileId=${encodeURIComponent(pid)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { items?: { id: string; title?: string; preview?: string; kind?: string }[] } | null) => {
          setLibrary((d?.items ?? []).map((it) => ({
            key: `lib-${it.id}`, group: "素材库", icon: Bookmark, tone: "amber",
            title: it.title || it.preview || "未命名素材", meta: it.kind === "real" ? "真实素材" : it.kind === "approved" ? "认可的好稿" : "AI 建议",
            href: `/dashboard/library`,
          })));
        })
        .catch(() => setLibrary([]));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [q, open]);

  const hits: Hit[] = useMemo(() => {
    const text = q.trim().toLowerCase();
    const match = (s: string) => !text || s.toLowerCase().includes(text);
    const w: Hit[] = (works ?? []).filter((x) => match(x.title)).slice(0, LIMIT_PER_GROUP).map((x) => {
      const next = nextStage(x.stages);
      return {
        key: `work-${x.id}`, group: "作品", icon: ListChecks, tone: "violet", title: x.title,
        meta: x.shoot_status === "published" ? "已发布" : next ? `下一步：${next}` : "内容做完了",
        href: next ? workStageUrl(x.id, next) : "/dashboard/works",
      };
    });
    const h: Hit[] = (history ?? []).filter((x) => match(x.title)).slice(0, LIMIT_PER_GROUP).map((x) => ({
      key: `his-${x.id}`, group: "历史记录", icon: History, tone: "sky", title: x.title, meta: `${x.taskType} · ${formatRelativeTime(x.at)}`, href: x.href,
    }));
    // 没输入时不显示素材库的旧结果（结果只在有关键词时才取）
    return [...w, ...(text ? library : []), ...h];
  }, [q, works, history, library]);

  const go = (h: Hit | undefined) => {
    if (!h) return;
    setOpen(false);
    setQ("");
    router.push(h.href);
  };

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(hits.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); go(hits[active]); }
  };

  const loading = open && (works === null || history === null);

  return (
    <div ref={boxRef} className="relative hidden md:block">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="flex h-[38px] w-[260px] items-center gap-2 rounded-xl border border-border bg-card/80 px-3 text-[13px] text-muted-foreground transition-colors hover:border-primary/40 lg:w-[300px]"
      >
        <Search className="h-[15px] w-[15px]" aria-hidden />
        搜作品、选题、素材…
        <kbd className="ml-auto rounded-md border border-border px-1.5 py-px text-[11px] font-sans">Ctrl K</kbd>
      </button>

      {open && (
        <div role="dialog" aria-label="搜索" className="absolute left-0 top-0 z-50 w-[560px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[18px] border border-border bg-card shadow-[0_30px_60px_-20px_rgb(20_10_60_/_0.45)]">
          <div className="flex h-[52px] items-center gap-2.5 border-b border-border px-4">
            <Search className="h-4 w-4 text-muted-foreground" aria-hidden />
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => { setQ(e.target.value); setActive(0); }}
              onKeyDown={onInputKey}
              placeholder="搜作品、选题、素材…"
              aria-label="搜索关键词"
              className="h-full flex-1 bg-transparent text-[14px] text-foreground outline-none placeholder:text-muted-foreground"
            />
            <kbd className="rounded-md border border-border px-1.5 py-px text-[11px] font-sans text-muted-foreground">Esc</kbd>
          </div>
          <div className="max-h-[420px] overflow-y-auto py-1.5" role="listbox">
            {loading && <p className="px-4 py-3 text-[12.5px] text-muted-foreground">正在读你的作品和历史…</p>}
            {!loading && hits.length === 0 && <p className="px-4 py-6 text-center text-[12.5px] text-muted-foreground">{q.trim() ? "没搜到，换个词试试" : "还没有作品和历史记录"}</p>}
            {(["作品", "素材库", "历史记录"] as const).map((g) => {
              const list = hits.filter((h) => h.group === g);
              if (!list.length) return null;
              return (
                <div key={g}>
                  <div className="px-4 pb-1 pt-2.5 text-[11.5px] text-muted-foreground">{g} · {list.length}</div>
                  {list.map((h) => {
                    const idx = hits.indexOf(h);
                    return (
                      <button
                        key={h.key}
                        type="button"
                        role="option"
                        aria-selected={idx === active}
                        onMouseEnter={() => setActive(idx)}
                        onClick={() => go(h)}
                        className={`flex w-full items-center gap-2.5 px-4 py-2 text-left text-[13px] ${idx === active ? "bg-primary/12" : ""}`}
                      >
                        <IconTile icon={h.icon} tone={h.tone} size="sm" />
                        <span className="min-w-0 flex-1 truncate text-foreground">{h.title}</span>
                        <span className="shrink-0 text-[11.5px] text-muted-foreground">{h.meta}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
          <div className="flex gap-3.5 border-t border-border px-4 py-2.5 text-[11.5px] text-muted-foreground">
            <span>↑↓ 选择</span><span>回车 打开</span><span>Esc 关闭</span>
            <span className="ml-auto">只搜你自己的作品、素材和历史</span>
          </div>
        </div>
      )}
    </div>
  );
}
