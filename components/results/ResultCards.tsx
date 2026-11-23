"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Bookmark, ChevronDown, ChevronRight, LayoutGrid, Loader2, Palette, UserRound, Users, Video, Wallet, type LucideIcon } from "lucide-react";
import { Markdown } from "@/components/markdown";
import { WordDownloadButton } from "@/components/ui/WordDownloadButton";
import { Card, CheckBox, DimensionCard, Tag, cx, type Tone } from "@/components/kit";
import { EDIT_SECTION_EVENT } from "@/components/positioning/SectionEditor";
import { useResultToolbarSlot } from "@/components/workspace/resultSlots";
import { usePickFlow } from "@/components/workspace/usePickFlow";
import type { CreationContext, CreationTarget } from "@/lib/creation-flow";
import { dealReasonNotes, parseDirectionCards, parsePlanCards, parsePositioningCards, parseReview, parseShotTable, parseTitleCards, type DealCardData } from "@/lib/result-cards";
import { parseDealReasons } from "@/lib/deal-reasons";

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

/* ---------------- 内容规划（设计稿 P0ContentPlan：配比条 + 两列方向卡） ---------------- */

const ROLE_COLOR: Record<string, string> = { 流量型: "#7C3AED", 人设型: "#0EA5E9", 变现型: "#F472B6" };
const ROLE_JOB: Record<string, string> = { 流量型: "拉新", 人设型: "立信任", 变现型: "带成交" };

export function PlanCards({ view, context }: { view: string; context?: CreationContext }) {
  const parsed = parsePlanCards(view);
  const flow = usePickFlow({ view, parts: parsed?.parts, source: "content-plan", noun: "方向", context });
  if (!parsed) return null;
  const total = parsed.mix.reduce((n, m) => n + m.n, 0);
  return (
    <div className="space-y-3">
      <PickToolbar flow={flow} noun="方向" unit="个" next={{ target: "direction", label: "去出思路" }} />
      {parsed.parts.intro.trim() && <RestDoc text={parsed.parts.intro} />}
      {total > 0 && (
        <Card className="px-5 py-4">
          <div className="flex items-baseline gap-2"><h3 className="text-[14px] font-semibold text-foreground">配比</h3><span className="text-[12px] text-muted-foreground">共 {total} 条，按各方向的条数加起来</span></div>
          <div className="mt-3 flex h-3 overflow-hidden rounded-full" aria-hidden>
            {parsed.mix.map((m) => <i key={m.role} style={{ width: `${(m.n / total) * 100}%`, background: ROLE_COLOR[m.role] }} />)}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
            {parsed.mix.map((m) => (
              <span key={m.role} className="inline-flex items-center gap-1.5">
                <i className="h-2 w-2 rounded-full" style={{ background: ROLE_COLOR[m.role] }} />
                <span className="text-foreground">{m.role} {m.n} 条</span>{ROLE_JOB[m.role]}
              </span>
            ))}
          </div>
        </Card>
      )}
      <div className="grid gap-3 xl:grid-cols-2">
        {parsed.cards.map((c) => {
          const on = flow.picked.has(c.id);
          return (
            <Card key={c.id} as="article" className={cx("flex gap-3 px-[18px] py-4 transition-shadow", on && "!border-primary shadow-[0_0_0_3px_hsl(var(--primary)/0.14)]")}>
              <CheckBox checked={on} onChange={(v) => flow.toggle(c.id, v)} label={`选择：${c.title}`} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <b className="mr-1 text-[15px] font-semibold leading-snug text-foreground">{c.title}</b>
                  {c.role && <Tag status="primary">{c.role}</Tag>}
                  {c.count && <Tag>{c.count} 条</Tag>}
                </div>
                {c.scope && <p className="mt-1.5 line-clamp-3 text-[12.5px] leading-relaxed text-muted-foreground">{c.scope}</p>}
                {(c.type || c.rhythm) && <p className="mt-1 text-[11.5px] text-muted-foreground">{[c.type, c.rhythm].filter(Boolean).join(" · ")}</p>}
                <FullText body={c.item.body} board="内容规划" />
              </div>
            </Card>
          );
        })}
      </div>
      <RestDoc text={parsed.parts.footer} />
    </div>
  );
}

/* ---------------- 审稿（设计稿 P0Review：三个分数块 + 问题卡改前改后 + 改后整稿） ---------------- */

const LEVEL: Record<string, { text: string; status: "danger" | "warn" | "neutral" }> = {
  must: { text: "必须改", status: "danger" },
  suggest: { text: "建议改", status: "warn" },
  nice: { text: "锦上添花", status: "neutral" },
};

export function ReviewCards({ view }: { view: string }) {
  const parsed = parseReview(view);
  if (!parsed) return null;
  const must = parsed.issues.filter((i) => i.level === "must").length;
  const tiles = [
    { label: "综合得分", value: parsed.score ?? "—", unit: parsed.score ? `分${parsed.grade ? ` · ${parsed.grade}` : ""}` : "", danger: false },
    { label: "发现问题", value: String(parsed.issues.length), unit: "处", danger: false },
    { label: "必须改", value: String(must), unit: "处", danger: must > 0 },
  ];
  return (
    <div className="space-y-3">
      <Toolbar meta={`发现 ${parsed.issues.length} 处${must ? ` · 必须改 ${must} 处` : ""}`} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tiles.map((t) => (
          <Card key={t.label} className="px-4 py-3">
            <small className="block text-[11.5px] text-muted-foreground">{t.label}</small>
            <b className={cx("text-[26px] font-bold tabular-nums", t.danger ? "text-rose-600 dark:text-rose-400" : "text-foreground")}>{t.value}</b>
            {t.unit && <span className="ml-1 text-[12px] text-muted-foreground">{t.unit}</span>}
          </Card>
        ))}
      </div>
      <div className="grid gap-3 xl:grid-cols-2">
        <div className="space-y-2.5">
          {parsed.issues.map((it, i) => (
            <Card key={i} as="article" className="px-4 py-3.5">
              <div className="flex items-center gap-2">
                {it.level && <Tag status={LEVEL[it.level].status}>{LEVEL[it.level].text}</Tag>}
                <span className="text-[11.5px] text-muted-foreground">第 {i + 1} 处</span>
              </div>
              {it.old && <div className="mt-2 rounded-[10px] bg-rose-500/10 px-3 py-2 text-[13px] text-foreground line-through decoration-rose-400/60">{it.old}</div>}
              {it.fix && <div className="mt-1.5 rounded-[10px] bg-emerald-500/10 px-3 py-2 text-[13px] font-medium text-foreground">{it.fix}</div>}
              {it.why && <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">{it.why}</p>}
            </Card>
          ))}
        </div>
        <RestDoc title="改后整稿" text={parsed.revised} />
      </div>
      <RestDoc text={parsed.rest} />
    </div>
  );
}

/* ---------------- 成交理由（设计稿 P0DealReason：三档理由卡，勾选的就是要保存的那几个） ---------------- */

const DEAL_TAG = {
  ok: { text: "适用", status: "ok" as const },
  maybe: { text: "可能", status: "warn" as const },
  no: { text: "不适用", status: "neutral" as const },
};

export function DealReasonCards({ view, selected, onToggle, onSave, saving, saveLabel }: {
  view: string;
  /** 页面已有的勾选（和左栏「选择要用的成交理由」同一份） */
  selected: string[];
  onToggle: (label: string) => void;
  onSave: () => void;
  saving: boolean;
  saveLabel: string;
}) {
  const [onlyFit, setOnlyFit] = useState(false);
  const { applicable, notApplicable } = parseDealReasons(view);
  if (applicable.length + notApplicable.length < 3) return null;
  const notes = dealReasonNotes(view);
  const noteOf = (label: string) => notes.get(label) ?? [...notes.entries()].find(([k]) => k.includes(label))?.[1] ?? null;
  const cards: DealCardData[] = [
    ...applicable.map((r) => ({ label: r.label, score: r.score, status: "ok" as const, note: noteOf(r.label) })),
    ...notApplicable
      .map((r) => ({ label: r.label, score: r.score, status: (r.score >= 4 ? "maybe" : "no") as "maybe" | "no", note: noteOf(r.label) }))
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0)),
  ];
  const shown = onlyFit ? cards.filter((c) => c.status === "ok") : cards;
  const n = (s: DealCardData["status"]) => cards.filter((c) => c.status === s).length;
  const suggest = view.match(/^#{1,3}\s*建议主打[\s\S]*$/m)?.[0] ?? "";
  return (
    <div className="space-y-3">
      <Toolbar meta={`适用 ${n("ok")} · 可能 ${n("maybe")} · 不适用 ${n("no")}`}>
        <button type="button" onClick={() => setOnlyFit((v) => !v)} className={OBTN} aria-pressed={onlyFit}>{onlyFit ? "看全部" : "只看适用"}</button>
        <button type="button" onClick={onSave} disabled={saving || selected.length === 0} className={GBTN}>
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}{saveLabel}
        </button>
      </Toolbar>
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((c) => {
          const on = selected.includes(c.label);
          return (
            <Card key={c.label} as="article" className={cx("flex gap-2.5 px-4 py-3 transition-shadow", on && "!border-primary shadow-[0_0_0_3px_hsl(var(--primary)/0.14)]", c.status === "no" && !on && "opacity-60")}>
              <CheckBox checked={on} onChange={() => onToggle(c.label)} label={`选择：${c.label}`} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <b className="text-[14px] font-semibold text-foreground">{c.label}</b>
                  <Tag status={DEAL_TAG[c.status].status}>{DEAL_TAG[c.status].text}{c.score !== null ? ` ${c.score} 分` : ""}</Tag>
                </div>
                {c.note && <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">{c.note}</p>}
              </div>
            </Card>
          );
        })}
      </div>
      <RestDoc text={suggest} />
    </div>
  );
}

/* ---------------- 账号定位（设计稿 PagePositioning：一句话定位 + 六维卡片 3×2） ---------------- */

const DIM_LOOK: Record<string, { icon: LucideIcon; tone: Tone }> = {
  persona: { icon: UserRound, tone: "violet" },
  audience: { icon: Users, tone: "sky" },
  content: { icon: LayoutGrid, tone: "amber" },
  presentation: { icon: Video, tone: "rose" },
  tone: { icon: Palette, tone: "emerald" },
  monetize: { icon: Wallet, tone: "violet" },
};

export function PositioningCards({ view, canEdit }: {
  view: string;
  /** 这份定位对得上库里一条记录时才能逐节改（页面的 editTarget）；对不上就不放「改这条」 */
  canEdit: boolean;
}) {
  const parsed = parsePositioningCards(view);
  const [open, setOpen] = useState<string | null>(null);
  if (!parsed) return null;
  return (
    <div className="space-y-3">
      <Toolbar meta={`${parsed.dims.length} 维${parsed.dims.length < 6 ? " · 快速版" : ""}`} />
      {parsed.oneline && (
        <Card className="relative overflow-hidden px-6 py-5">
          <span aria-hidden className="absolute -top-3 left-4 select-none font-serif text-[72px] leading-none text-primary/15">“</span>
          <small className="relative block text-[12px] text-muted-foreground">一句话定位</small>
          <b className="relative mt-1 block text-[19px] font-bold leading-snug text-foreground">{parsed.oneline}</b>
        </Card>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {parsed.dims.map((d, i) => {
          const look = DIM_LOOK[d.key] ?? { icon: LayoutGrid, tone: "violet" as Tone };
          return (
            <div key={d.key} className="flex flex-col">
              <DimensionCard
                icon={look.icon}
                tone={look.tone}
                name={d.name}
                no={String(i + 1).padStart(2, "0")}
                conclusion={<span className="line-clamp-3">{d.conclusion}</span>}
                reason={d.reason ? <span className="line-clamp-3">{d.reason}</span> : undefined}
                action={
                  <div className="flex items-center gap-3 text-[12px]">
                    <button type="button" onClick={() => setOpen(open === d.key ? null : d.key)} className="text-primary hover:underline" aria-expanded={open === d.key}>
                      {open === d.key ? "收起" : "看全文"}
                    </button>
                    {canEdit && (
                      <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(EDIT_SECTION_EVENT, { detail: d.key }))} className="text-muted-foreground hover:text-primary">
                        改这条 ›
                      </button>
                    )}
                  </div>
                }
              />
            </div>
          );
        })}
      </div>
      {open && (() => {
        const d = parsed.dims.find((x) => x.key === open)!;
        return <RestDoc title={d.name} text={d.body} />;
      })()}
      <RestDoc text={parsed.rest} />
    </div>
  );
}
