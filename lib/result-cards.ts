/**
 * 各创作板块结果卡要的拆分（界面还原阶段 4，2026-11-23，设计稿 P0Title / P0Direction / P0Storyboard）。
 *
 * 都是纯函数：拆得出来返回卡片数据，拆不出来返回 null，页面照旧显示文档卡（第七节第 7 条拍板）。
 * 拆条一律用 lib/creation-items（和底部「继续创作」同一个拆法），卡片上的勾选才能和它对上。
 * 卡片只是摘要，原文不丢：每张卡都有「展开全文」，「看原文」能切回整份 Markdown。
 */
import { splitCreationItems, type CreationItem, type CreationItems } from './creation-items';

/** 「- **字段名**：内容」这一类行 → { 字段名: 内容 } */
export function bulletFields(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of body.split('\n')) {
    const m = line.match(/^\s*[-*]\s*\*\*(.+?)\*\*\s*[：:]?\s*(.*)$/);
    if (m && !(m[1] in out)) out[m[1].replace(/[：:]$/, '').trim()] = m[2].replace(/\*\*/g, '').trim();
  }
  return out;
}

const cache = new Map<string, unknown>();
function memo<T>(key: string, fn: () => T): T {
  if (cache.has(key)) return cache.get(key) as T;
  const v = fn();
  if (cache.size > 40) cache.clear();
  cache.set(key, v);
  return v;
}

/* ---------------- 标题 ---------------- */

export interface TitleCardData { id: string; item: CreationItem; title: string; chars: string | null; hook: string | null; motive: string | null; recommended: boolean }

/**
 * 标题板块的输出（lib/title-standards）：「### N. 标题原文」+ 字数 / 目的 / 用的钩子 / 赌的动机 …，
 * 最后「### 🎯 投放建议」里「首选」点名一个。一半以上认得出「字数」或「用的钩子」才用卡片。
 */
export function parseTitleCards(view: string): { parts: CreationItems; cards: TitleCardData[] } | null {
  return memo(`title:${view}`, () => {
    const parts = splitCreationItems(view);
    if (parts.items.length < 2) return null;
    const first = (parts.footer.match(/首选\**\s*[：:]\s*(?:第\s*)?(\d+)/) || [])[1];
    const cards = parts.items.map((it, i) => {
      const f = bulletFields(it.body);
      const title = it.label.replace(/^\d+\s*[.、]\s*/, '').replace(/^[《「“"]|[》」”"]$/g, '').trim();
      return {
        id: it.id, item: it, title,
        chars: f['字数'] || null,
        hook: f['用的钩子']?.replace(/[（(].*$/, '').trim() || null,
        motive: f['赌的动机']?.split(/[，,。（(]/)[0].trim() || null,
        recommended: first ? Number(first) === i + 1 : false,
      };
    });
    const ok = cards.filter((c) => c.chars || c.hook).length;
    return ok >= Math.ceil(cards.length / 2) ? { parts, cards } : null;
  });
}

/* ---------------- 创作方向 ---------------- */

export interface DirectionCardData {
  id: string; item: CreationItem; title: string;
  /** 一句话：核心思路 > 内容方向 */
  idea: string | null;
  purpose: string | null; why: string | null;
  tags: string[];
  recommended: boolean;
}

/**
 * 创作方向的输出（lib/direction）：「### 方向N：名字」+ 字段，最后「### 我推荐先做：方向N「名字」」。
 * 推荐的那个排第一、用大卡；其余两列小卡。
 */
export function parseDirectionCards(view: string): { parts: CreationItems; cards: DirectionCardData[] } | null {
  return memo(`direction:${view}`, () => {
    const parts = splitCreationItems(view);
    const dirs = parts.items.filter((it) => it.kind === 'direction');
    if (dirs.length < 2 || dirs.length !== parts.items.length) return null;
    const rec = (parts.footer.match(/我推荐先做[：:]?\s*方向\s*(\d+)/) || [])[1];
    const cards = dirs.map((it, i) => {
      const f = bulletFields(it.body);
      const short = (s?: string) => (s && s.length <= 8 ? s : null);
      return {
        id: it.id, item: it,
        title: it.label.replace(/^方向\s*\d+\s*[：:]\s*/, '').trim(),
        idea: f['核心思路'] || f['内容方向'] || null,
        purpose: f['目的'] || null,
        why: f['为什么能达到目的'] || f['为什么'] || null,
        tags: [short(f['目的']?.split(/[，,。（(：:]/)[0]), f['难度'] ? `难度 ${f['难度'].split(/[，,。（(\s]/)[0]}` : null, short(f['节奏']?.split(/[，,。（(]/)[0])].filter((x): x is string => !!x),
        recommended: rec ? Number(rec) === i + 1 : false,
      };
    });
    const ok = cards.filter((c) => c.idea).length;
    if (ok < Math.ceil(cards.length / 2)) return null;
    // 推荐的排第一
    cards.sort((a, b) => Number(b.recommended) - Number(a.recommended));
    return { parts, cards };
  });
}

/* ---------------- 分镜表 ---------------- */

export interface ShotRow { no: string; size: string; move: string; picture: string; line: string; seconds: string; note: string }

/**
 * 分镜表（lib/storyboard-standards 的列序：| 镜号 | 景别 | 运镜 | 画面 | 台词 | 时长 | 拍摄要点 |）。
 * 和系统核对（auditStoryboard）用同一条认行规则：以 | 开头、第一格是纯数字。
 * 表格以外的说明（开头一段、拍摄清单、注意事项）原样留给文档卡，不丢。
 */
export function parseShotTable(view: string): { rows: ShotRow[]; before: string; after: string; sizes: { name: string; n: number }[] } | null {
  return memo(`shots:${view}`, () => {
    const lines = view.split('\n');
    const isRow = (l: string) => /^\s*\|\s*\d+\s*\|/.test(l);
    const firstRow = lines.findIndex(isRow);
    if (firstRow < 0) return null;
    let start = firstRow;
    while (start > 0 && /^\s*\|/.test(lines[start - 1])) start--;
    let end = firstRow;
    while (end + 1 < lines.length && /^\s*\|/.test(lines[end + 1])) end++;
    const rows = lines.slice(firstRow, end + 1).filter(isRow).map((l) => {
      const c = l.split('|').map((x) => x.replace(/\*\*/g, '').replace(/<br\s*\/?>/gi, ' ').trim());
      return { no: c[1] ?? '', size: c[2] ?? '', move: c[3] ?? '', picture: c[4] ?? '', line: c[5] ?? '', seconds: c[6] ?? '', note: c[7] ?? '' };
    });
    if (rows.length < 2) return null;
    const order = ['特写', '近景', '中景', '全景', '远景'];
    const count = new Map<string, number>();
    for (const r of rows) {
      const k = order.find((o) => r.size.includes(o)) ?? '其他';
      count.set(k, (count.get(k) ?? 0) + 1);
    }
    const sizes = [...order, '其他'].filter((k) => count.get(k)).map((name) => ({ name, n: count.get(name)! }));
    return { rows, before: lines.slice(0, start).join('\n').trim(), after: lines.slice(end + 1).join('\n').trim(), sizes };
  });
}

/* ---------------- 内容规划 ---------------- */

export interface PlanCardData {
  id: string; item: CreationItem; title: string;
  role: string | null; type: string | null; scope: string | null; count: number | null; rhythm: string | null;
}

/**
 * 内容规划（lib/content-plan）：「### 方向N：…」+ 视频目的 / 内容类型 / 内容方向 / 本月条数 / 节奏。
 * 配比条按各方向的「视频目的 × 本月条数」加起来画。
 */
export function parsePlanCards(view: string): { parts: CreationItems; cards: PlanCardData[]; mix: { role: string; n: number }[] } | null {
  return memo(`plan:${view}`, () => {
    const parts = splitCreationItems(view);
    const dirs = parts.items.filter((it) => it.kind === 'direction');
    if (dirs.length < 2 || dirs.length !== parts.items.length) return null;
    const cards = dirs.map((it) => {
      const f = bulletFields(it.body);
      const n = Number((f['本月条数'] || '').match(/\d+/)?.[0]);
      return {
        id: it.id, item: it,
        title: it.label.replace(/^方向\s*\d+\s*[：:]\s*/, '').trim(),
        role: f['视频目的']?.match(/流量型|人设型|变现型/)?.[0] ?? null,
        type: f['内容类型']?.split(/[，,。（(｜|]/)[0].trim() || null,
        scope: f['内容方向'] || null,
        count: Number.isFinite(n) && n > 0 ? n : null,
        rhythm: f['节奏'] || null,
      };
    });
    if (cards.filter((c) => c.role || c.count).length < Math.ceil(cards.length / 2)) return null;
    const sum = new Map<string, number>();
    for (const c of cards) if (c.role && c.count) sum.set(c.role, (sum.get(c.role) ?? 0) + c.count);
    const mix = ['流量型', '人设型', '变现型'].filter((r) => sum.get(r)).map((role) => ({ role, n: sum.get(role)! }));
    return { parts, cards, mix };
  });
}

/* ---------------- 审稿优化 ---------------- */

export interface ReviewIssue { level: 'must' | 'suggest' | 'nice' | null; old: string; why: string; fix: string }

/** 「### N. 小节名」切成小节；小节名去掉序号 */
function sectionsOf(view: string): { name: string; body: string; raw: string }[] {
  const out: { name: string; body: string; raw: string }[] = [];
  const re = /^#{2,4}\s*\d+\s*[.、]\s*(.+)$/gm;
  const marks = [...view.matchAll(re)];
  marks.forEach((m, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].index! : view.length;
    const raw = view.slice(m.index!, end);
    out.push({ name: m[1].replace(/[*#]/g, '').trim(), body: raw.slice(m[0].length).trim(), raw: raw.trim() });
  });
  return out;
}

/** 去掉箭头、加粗；整句被一对引号包着时才去引号（「家人们」是… 这种句中引号要留着） */
const clean = (s: string) => {
  const t = s.replace(/\*\*/g, '').replace(/^[\s→:：\-—]+|[\s→\-—]+$/g, '').trim();
  const m = t.match(/^[「“"]([^「“"」”"]*)[」”"]$/);
  return m ? m[1].trim() : t;
};

/**
 * 审稿结果（lib/review-standards 的输出格式）：总评、逐维度打分、问题清单、（逐句对照）、优化后的完整脚本、纯文字文案。
 * 问题清单每条「【问题】原文 →【为什么不行】… →【改成】…」，可能带 🔴🟡🟢。
 * 认不出问题清单或优化稿就返回 null。
 */
export function parseReview(view: string): {
  score: string | null; grade: string | null; issues: ReviewIssue[]; revised: string; rest: string;
} | null {
  return memo(`review:${view}`, () => {
    const secs = sectionsOf(view);
    const list = secs.find((s) => /问题清单/.test(s.name));
    const revised = secs.find((s) => /优化后/.test(s.name));
    if (!list || !revised) return null;
    const chunks = list.body.split(/(?=【问题】)/).filter((c) => c.includes('【问题】'));
    const issues: ReviewIssue[] = [];
    let prev = list.body.split('【问题】')[0];
    for (const c of chunks) {
      const old = c.match(/【问题】([\s\S]*?)(?=【为什么不行】|【改成】|$)/)?.[1] ?? '';
      const why = c.match(/【为什么不行】([\s\S]*?)(?=【改成】|$)/)?.[1] ?? '';
      const fix = c.match(/【改成】([\s\S]*?)$/)?.[1]?.split(/\n\s*\n|\n\s*(?:\d+[.、]|[-*])\s/)[0] ?? '';
      // 严重程度标在【问题】前面（「1. 🔴 【问题】…」），所以看上一段的末尾
      const lead = prev.slice(-12);
      const level = /🔴|必须改/.test(lead) ? 'must' : /🟡|建议改/.test(lead) ? 'suggest' : /🟢|锦上添花/.test(lead) ? 'nice' : null;
      if (clean(old) || clean(fix)) issues.push({ level, old: clean(old), why: clean(why), fix: clean(fix) });
      prev = c;
    }
    if (!issues.length) return null;
    const m = view.replace(/\*\*/g, '').match(/综合得分\s*[：:]\s*([\d.]+)\s*分?\s*[（(]?([^）)\n]{0,8})/);
    // 卡片以外：总评、逐维度打分、逐句对照、纯文字文案，原样留给文档卡
    const firstSec = view.search(/^#{2,4}\s*\d+\s*[.、]/m);
    const pre = firstSec > 0 ? view.slice(0, firstSec).trim() : '';
    const rest = [pre, ...secs.filter((s) => s !== list && s !== revised).map((s) => s.raw)].filter(Boolean).join('\n\n');
    return { score: m?.[1] ?? null, grade: m?.[2]?.trim() || null, issues, revised: revised.body, rest };
  });
}

/* ---------------- 成交理由 ---------------- */

export interface DealCardData { label: string; score: number | null; status: 'ok' | 'maybe' | 'no'; note: string | null }

/**
 * 成交理由（lib/deal-reasons）：适用的每个一节「### N. 名 · 9分」+「**为什么成立**：…」，
 * 不太适用的一行一个「名（几分）：原因」。适用 / 不适用的划分用页面已有的 parseDealReasons（自动勾选也是它），
 * 这里只补每张卡的一句话；4–6 分的算「可能」，单独标出来（设计稿的三档）。
 */
export function dealReasonNotes(view: string): Map<string, string> {
  const notes = new Map<string, string>();
  const parts = view.split(/^(?=#{2,4}\s*\d+\s*[.、)）]?\s*\S)/m);
  for (const p of parts) {
    const head = p.match(/^#{2,4}\s*\d+\s*[.、)）]?\s*(.+?)\s*[·・\-—|｜:：\s（(]\s*\d+(?:\.\d+)?\s*分/);
    if (!head) continue;
    const why = p.replace(/\*\*/g, '').match(/为什么成立\s*[：:]\s*([^\n]+)/)?.[1];
    if (why) notes.set(head[1].trim(), why.trim());
  }
  for (const line of view.split('\n')) {
    const m = line.match(/^\s*[-*•]?\s*(.+?)\s*[（(]\s*\d+(?:\.\d+)?\s*分\s*[）)]\s*[：:]\s*(.+)$/);
    if (m) notes.set(m[1].replace(/\*\*/g, '').trim(), m[2].replace(/\*\*/g, '').trim());
  }
  return notes;
}

/* ---------------- 账号定位（六维） ---------------- */

import { parsePositioning, SECTIONS as POSITIONING_SECTIONS } from './positioning-sections';

export interface DimensionData { key: string; name: string; conclusion: string; reason: string | null; body: string }

/** 每一维取哪个字段当结论、哪个当理由（lib/positioning-standards 的必写项） */
const DIM_FIELDS: Record<string, [string[], string[]]> = {
  persona: [['人设标签句'], ['验证', '用了哪个入口']],
  audience: [['一句话画像'], ['为什么是他们、不是另一批', '他们心里真正在想什么']],
  content: [['长期提供什么价值'], ['内容方向', '主力形式']],
  presentation: [['主要形式'], ['产能', '在哪拍']],
  tone: [['气质关键词'], ['正向匹配还是有意反差']],
  monetize: [['卖什么', '卖什么** + **客单价区间'], ['成交路径', '最缺的信任证据是什么']],
};
const DIM_KEYS = Object.keys(DIM_FIELDS);

/** 第一条「- **字段**：内容」的内容；没有字段行就取第一行正文 */
function firstValue(body: string): string | null {
  const f = Object.values(bulletFields(body)).find((v) => v.trim());
  if (f) return f;
  return body.split('\n').map((l) => l.replace(/^[\s>*-]+/, '').replace(/\*\*/g, '').trim()).find(Boolean) ?? null;
}

/**
 * 账号定位（设计稿 PagePositioning）：一句话定位 + 六维卡片（人设、用户、内容、呈现、风格、变现）。
 * 快速版只有前三维，有几维出几张。认不出人设定位或总共不到三维时返回 null，照旧文档卡。
 * 其余小节（核心结论、先说这一行、差异化、五件套……）按原顺序拼回去，留给文档卡。
 */
export function parsePositioningCards(view: string): { oneline: string | null; dims: DimensionData[]; rest: string } | null {
  return memo(`positioning:${view}`, () => {
    const parsed = parsePositioning(view);
    const dims: DimensionData[] = [];
    for (const key of DIM_KEYS) {
      const body = parsed[key]?.trim();
      if (!body) continue;
      const f = bulletFields(body);
      const [concKeys, reasonKeys] = DIM_FIELDS[key];
      const conclusion = concKeys.map((k) => f[k]).find(Boolean) || firstValue(body);
      if (!conclusion) continue;
      dims.push({
        key,
        name: POSITIONING_SECTIONS.find((s) => s.key === key)?.label ?? key,
        conclusion,
        reason: reasonKeys.map((k) => f[k]).find(Boolean) ?? null,
        body,
      });
    }
    if (dims.length < 3 || !dims.some((d) => d.key === 'persona')) return null;
    const onelineRaw = parsed.oneline?.trim() ?? '';
    const oneline = onelineRaw ? onelineRaw.split('\n').map((l) => l.replace(/^[\s>*-]+/, '').replace(/\*\*/g, '').trim()).find(Boolean) ?? null : null;
    // 其余部分：从原文里把一句话定位和做成卡片的几维剪掉，剩下的原样保留（认不出的小节也不丢）
    const cut = new Set(['oneline', ...dims.map((d) => d.key)]);
    const defs = POSITIONING_SECTIONS.filter((s) => cut.has(s.key));
    const kept: string[] = [];
    let skipLevel = 0;
    for (const line of view.split('\n')) {
      const h = line.match(/^(#{1,4})\s+(.+)$/);
      if (h) {
        const level = h[1].length;
        if (skipLevel && level <= skipLevel) skipLevel = 0;
        if (!skipLevel && defs.some((d) => d.match.test(h[2]) && level === d.level)) { skipLevel = level; continue; }
      }
      if (!skipLevel) kept.push(line);
    }
    // 「六维地基」空标题、整份方案的大标题（# 🎯 账号定位方案，工具条上已经写了）不再重复
    const rest = kept.join('\n').replace(/^#{1,3}\s*六维地基\s*$/m, '').replace(/^\s*#\s+[^\n]*账号定位方案[^\n]*\n/, '').replace(/\n{3,}/g, '\n\n').trim();
    return { oneline, dims, rest };
  });
}
