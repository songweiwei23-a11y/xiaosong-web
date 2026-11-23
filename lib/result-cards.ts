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
