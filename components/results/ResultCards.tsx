"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Bookmark, ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import { Markdown } from "@/components/markdown";
import { WordDownloadButton } from "@/components/ui/WordDownloadButton";
import { Card, CheckBox, Tag, cx } from "@/components/kit";
import { useResultToolbarSlot } from "@/components/workspace/resultSlots";
import { usePickFlow } from "@/components/workspace/usePickFlow";
import type { CreationContext, CreationTarget } from "@/lib/creation-flow";
import { parseDirectionCards, parseShotTable, parseTitleCards } from "@/lib/result-cards";

/**
 * 各板块的结果卡（界面还原阶段 4，2026-11-23）：标题卡、方向卡、分镜表。
 * 页面通过 ResultPanel 的 renderBody 用：先用 lib/result-cards 判断拆不拆得出来，拆不出来照旧文档卡。
 * 工具条（条数 · 已选 · 全选 · 收藏 · 带去下一步）挂到 ResultPanel 标题行的两格里（resultSlots）。
 */

const OBTN = "inline-flex h-[34px] items-center gap-1.5 rounded-[10px] border border-border bg-card/80 px-3 text-[12.5px] text-foreground hover:border-primary/40 disabled:opacity-60";
const GBTN = "btn-brand inline-flex h-9 items-center gap-1.5 rounded-[11px] px-4 text-[13px] font-bold disabled:cursor-not-allowed disabled:opacity-60";

/** 把「条数 · 已选」和右侧按钮挂到工具条；没有工具条位（不在 ResultPanel 里）时原地排一行 */
function Toolbar({ meta, children }: { meta: React.ReactNode; children?: React.ReactNode }) {
  const slot = useResultToolbarSlot();
  const metaNode = <span className="text-[12px] text-muted-foreground">{meta}</span>;
  return (
    <>
      {slot.meta && createPortal(metaNode, slot.meta)}
      {slot.actions ? (children ? createPortal(children, slot.actions) : null) : <div className="flex flex-wrap items-center gap-2">{metaNode}<span className="ml-auto" />{children}</div>}
    </>
  );
}

/** 整份结果里卡片以外的段落（开头说明、投放建议、先别做的……）原样排成文档卡 */
function RestDoc({ text, title }: { text: string; title?: string }) {
  if (!text.trim()) return null;
  return (
    <Card as="article" className="px-6 py-5">
      {title && <h3 className="mb-1 text-[13.5px] font-semibold text-foreground">{title}</h3>}
      <div className="kw-doc prose prose-slate max-w-none dark:prose-invert prose-p:text-[13.5px] prose-li:text-[13.5px]">
        <Markdown>{text}</Markdown>
      </div>
    </Card>
  );
}

function FullText({ body, board }: { body: string; board: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="mt-2 inline-flex items-center gap-1 text-[12px] text-primary hover:underline">
        {open ? "收起全文" : "展开全文"}
        <ChevronDown className={cx("h-3.5 w-3.5 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="kw-doc prose prose-slate mt-2 max-w-none border-t border-dashed border-border pt-3 dark:prose-invert prose-p:text-[13px] prose-li:text-[13px]">
          <Markdown>{body.replace(/^\s*#{1,4}[^\n]*\n/, "")}</Markdown>
          <div className="not-prose mt-2"><WordDownloadButton content={body} board={board} label="这一条下载 Word" /></div>
        </div>
      )}
    </>
  );
}

function PickToolbar({ flow, noun, unit, next }: {
  flow: ReturnType<typeof usePickFlow>;
  noun: string;
  unit: string;
  next: { target: CreationTarget; label: string };
}) {
  return (
    <Toolbar meta={`${flow.total} ${unit} · 已选 ${flow.picked.size} ${unit}`}>
      <button type="button" onClick={flow.toggleAll} className={OBTN}>{flow.allPicked ? "全不选" : "全选"}</button>
      <button type="button" onClick={() => void flow.favorite([...flow.picked])} disabled={flow.fav} className={OBTN}>
        <Bookmark className="h-3.5 w-3.5" aria-hidden />{flow.fav ? "收藏中…" : "收藏"}
      </button>
      <button type="button" onClick={() => void flow.carry(next.target)} disabled={flow.busy || flow.picked.size === 0} className={GBTN} title={`只带勾中的${noun}，到那边自动填好`}>
        {flow.busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
        带 {flow.picked.size} {unit}{next.label}<ChevronRight className="h-3.5 w-3.5" aria-hidden />
      </button>
    </Toolbar>
  );
}

/* ---------------- 标题卡（设计稿 P0Title：两列大字卡） ---------------- */

export function TitleCards({ view, context }: { view: string; context?: CreationContext }) {
  const parsed = parseTitleCards(view);
  const flow = usePickFlow({ view, parts: parsed?.parts, source: "title", noun: "标题", context, partial: "title" });
  if (!parsed) return null;
  return (
    <div className="space-y-3">
      <PickToolbar flow={flow} noun="标题" unit="个" next={{ target: "script", label: "去改脚本" }} />
      {parsed.parts.intro.trim() && <RestDoc text={parsed.parts.intro} />}
      <div className="grid gap-3 xl:grid-cols-2">
        {parsed.cards.map((c) => {
          const on = flow.picked.has(c.id);
          return (
            <Card key={c.id} as="article" className={cx("flex gap-3 px-[18px] py-4 transition-shadow", on && "!border-primary shadow-[0_0_0_3px_hsl(var(--primary)/0.14)]")}>
              <CheckBox checked={on} onChange={(v) => flow.toggle(c.id, v)} label={`选择：${c.title}`} />
              <div className="min-w-0 flex-1">
                <div className="text-[16px] font-bold leading-snug text-foreground">{c.title}</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {c.hook && <Tag status="primary">{c.hook}</Tag>}
                  {c.motive && <Tag>{c.motive}</Tag>}
                  {c.chars && <Tag>{c.chars}</Tag>}
                  {c.recommended && <Tag status="ok">首选</Tag>}
                </div>
                <FullText body={c.item.body} board="标题封面" />
              </div>
            </Card>
          );
        })}
      </div>
      <RestDoc text={parsed.parts.footer} />
    </div>
  );
}

/* ---------------- 方向卡（设计稿 P0Direction：推荐大卡 + 两列小卡） ---------------- */

export function DirectionCards({ view, context }: { view: string; context?: CreationContext }) {
  const parsed = parseDirectionCards(view);
  const flow = usePickFlow({ view, parts: parsed?.parts, source: "direction", noun: "方向", context });
  if (!parsed) return null;
  const [lead, ...rest] = parsed.cards;
  const featured = lead.recommended ? lead : null;
  const grid = featured ? rest : parsed.cards;
  return (
    <div className="space-y-3">
      <PickToolbar flow={flow} noun="方向" unit="个" next={{ target: "topic", label: "去出选题" }} />
      {parsed.parts.intro.trim() && <RestDoc text={parsed.parts.intro} />}
      {featured && (
        <Card as="article" className={cx("flex gap-3.5 border-primary/40 bg-primary/[0.06] px-5 py-[18px]", flow.picked.has(featured.id) && "!border-primary shadow-[0_0_0_3px_hsl(var(--primary)/0.14)]")}>
          <CheckBox checked={flow.picked.has(featured.id)} onChange={(v) => flow.toggle(featured.id, v)} label={`选择：${featured.title}`} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="btn-brand rounded-full px-2.5 py-0.5 text-[11.5px] font-bold">开物推荐</span>
              <b className="text-[16px] font-bold leading-snug text-foreground">{featured.title}</b>
            </div>
            <ul className="mt-2.5 space-y-1 text-[13px] leading-relaxed text-foreground">
              {featured.purpose && <li><span className="text-muted-foreground">目的：</span>{featured.purpose}</li>}
              {featured.idea && <li><span className="text-muted-foreground">思路：</span>{featured.idea}</li>}
              {featured.why && <li><span className="text-muted-foreground">为什么：</span>{featured.why}</li>}
            </ul>
            {featured.tags.length > 0 && <div className="mt-2.5 flex flex-wrap gap-1.5">{featured.tags.map((t, i) => <Tag key={t} status={i === 0 ? "primary" : "neutral"}>{t}</Tag>)}</div>}
            <FullText body={featured.item.body} board="创作方向" />
          </div>
        </Card>
      )}
      <div className="grid gap-3 xl:grid-cols-2">
        {grid.map((c) => {
          const on = flow.picked.has(c.id);
          return (
            <Card key={c.id} as="article" className={cx("flex gap-3 px-[18px] py-4 transition-shadow", on && "!border-primary shadow-[0_0_0_3px_hsl(var(--primary)/0.14)]")}>
              <CheckBox checked={on} onChange={(v) => flow.toggle(c.id, v)} label={`选择：${c.title}`} />
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-semibold leading-snug text-foreground">{c.title}</div>
                {c.idea && <p className="mt-1 line-clamp-3 text-[12.5px] leading-relaxed text-muted-foreground">{c.idea}</p>}
                {c.tags.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{c.tags.map((t, i) => <Tag key={t} status={i === 0 ? "primary" : "neutral"}>{t}</Tag>)}</div>}
                <FullText body={c.item.body} board="创作方向" />
              </div>
            </Card>
          );
        })}
      </div>
      <RestDoc text={parsed.parts.footer} />
    </div>
  );
}

/* ---------------- 分镜表（设计稿 P0Storyboard：景别分布条 + 表格） ---------------- */

const SIZE_COLOR: Record<string, string> = { 特写: "#7C3AED", 近景: "#A78BFA", 中景: "#0EA5E9", 全景: "#F472B6", 远景: "#F59E0B", 其他: "#94A3B8" };
const FIRST_ROWS = 10;

export function ShotTable({ view }: { view: string }) {
  const parsed = parseShotTable(view);
  const [all, setAll] = useState(false);
  if (!parsed) return null;
  const { rows, sizes } = parsed;
  const total = Math.round(rows.reduce((n, r) => n + (Number((r.seconds.match(/[\d.]+/) || [])[0]) || 0), 0) * 10) / 10;
  const shown = all ? rows : rows.slice(0, FIRST_ROWS);
  const hasNote = rows.some((r) => r.note);
  return (
    <div className="space-y-3">
      <Toolbar meta={`${rows.length} 个镜头 · 合计 ${total} 秒`} />
      {parsed.before && <RestDoc text={parsed.before} />}
      <Card className="flex flex-wrap items-center gap-3 px-[18px] py-3 text-[12px] text-muted-foreground">
        <span className="font-medium text-foreground">景别</span>
        <div className="flex h-2 min-w-[160px] flex-1 overflow-hidden rounded-full" aria-hidden>
          {sizes.map((s) => <i key={s.name} style={{ width: `${(s.n / rows.length) * 100}%`, background: SIZE_COLOR[s.name] }} />)}
        </div>
        <span>{sizes.map((s) => `${s.name} ${s.n}`).join(" · ")}</span>
      </Card>
      <Card className="overflow-x-auto px-2 pb-1 pt-1.5">
        <table className="w-full min-w-[560px] border-collapse text-[12.5px]">
          <thead>
            <tr className="text-left text-[11.5px] text-muted-foreground">
              {["镜号", "景别", "运镜", "画面", "台词 / 字幕", "时长", ...(hasNote ? ["拍摄要点"] : [])].map((h) => <th key={h} className="whitespace-nowrap px-2.5 py-2 font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.no} className="border-t border-border align-top">
                <td className="px-2.5 py-2.5"><span className="inline-flex h-6 w-7 items-center justify-center rounded-[7px] bg-primary/12 text-[11.5px] font-bold tabular-nums text-primary">{r.no.padStart(2, "0")}</span></td>
                <td className="px-2.5 py-2.5"><span className="whitespace-nowrap rounded-[7px] border border-border px-1.5 py-0.5 text-[11.5px]">{r.size || "—"}</span></td>
                <td className="whitespace-nowrap px-2.5 py-2.5 text-muted-foreground">{r.move}</td>
                <td className="px-2.5 py-2.5 text-foreground">{r.picture}</td>
                <td className="px-2.5 py-2.5 text-foreground">{r.line}</td>
                <td className="whitespace-nowrap px-2.5 py-2.5 text-center tabular-nums text-muted-foreground">{r.seconds}</td>
                {hasNote && <td className="px-2.5 py-2.5 text-[12px] text-muted-foreground">{r.note}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length > FIRST_ROWS && (
          <button type="button" onClick={() => setAll((v) => !v)} className="w-full px-3 py-2 text-left text-[12px] text-primary hover:underline">
            {all ? "收起，只看前 10 个镜头" : `还有 ${rows.length - FIRST_ROWS} 个镜头 · 展开全部`}
          </button>
        )}
      </Card>
      <RestDoc text={parsed.after} />
    </div>
  );
}
