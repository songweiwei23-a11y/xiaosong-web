/**
 * 把一条选题的正文拆成卡片要的几格（界面还原阶段 4，2026-11-23，设计稿 T2 的选题卡）。
 *
 * 选题提示词（lib/boards/topic-query）要求每条按固定栏目写：
 *   **0️⃣ 视频目的** / **视频任务** / **🅰 打法** / **1️⃣ 爆款元素** / **2️⃣ 开篇钩子** /
 *   **3️⃣ 内容方向及目的** / **4️⃣ 脚本结构** / **5️⃣ 结尾行动指令** / …
 * 栏目名可能和内容写在同一行（「视频目的：流量型——…」），也可能单独一行、内容在下一行。
 *
 * 卡片只摘四格（目的、开头、结构、结尾）和几个标签（目的类型、打法、爆款元素），
 * 正文一个字不丢——卡片上有「展开全文」。拆不出来（栏目对不上）时返回 null，页面退回 Markdown。
 */
import { VIRAL_ELEMENTS } from './viral-elements';

export interface TopicCardFields {
  /** 流量型 / 人设型 / 变现型 */
  role: string | null;
  /** 打法的短名：「第 5 计 xxx」「四大脚本 · xxx」；写成长句的不当标签 */
  tactic: string | null;
  elements: string[];
  purpose: string | null;
  hook: string | null;
  structure: string | null;
  ending: string | null;
}

type Key = 'role' | 'task' | 'tactic' | 'elements' | 'hook' | 'direction' | 'structure' | 'ending' | 'other';

/** 栏目名 → 归到哪一格。长的写前面，「结尾行动指令」先于「结尾」匹配 */
const FIELDS: [RegExp, Key][] = [
  [/^视频目的/, 'role'],
  [/^视频任务/, 'task'],
  [/^打法/, 'tactic'],
  [/^爆款元素/, 'elements'],
  [/^(开篇钩子|开头钩子|开头文案|开头)/, 'hook'],
  [/^内容方向及目的/, 'direction'],
  [/^脚本结构/, 'structure'],
  [/^(结尾行动指令|结尾动作|结尾)/, 'ending'],
  [/^(执行要点|成交理由|承接|关键画面|场景设置)/, 'other'],
];

/** 去掉行首的列表符号、表情数字（0️⃣）、🅰、圈号、加粗记号 */
function bare(line: string): string {
  return line
    .replace(/\*\*/g, '')
    .replace(/^\s*(?:[-*>]\s*)?/, '')
    .replace(/^(?:\d️?⃣|🅰️?|[①-⑩])\s*/u, '')
    .trim();
}

/** 一行是不是栏目名：带加粗、表情数字，或「栏目名：」开头 */
function fieldOf(raw: string): { key: Key; rest: string } | null {
  const line = bare(raw);
  const looksLikeHeader = /\*\*/.test(raw) || /\d️?⃣|🅰/u.test(raw) || /^[^：:]{2,10}[：:]/.test(line);
  if (!looksLikeHeader) return null;
  for (const [re, key] of FIELDS) {
    const m = line.match(re);
    if (!m) continue;
    const rest = line.slice(m[0].length).replace(/^（[^）]*）/, '').replace(/^\([^)]*\)/, '').replace(/^\s*[：:]\s*/, '').trim();
    return { key, rest };
  }
  return null;
}

/** 一格只要第一行有内容的话（去列表符号、加粗；分隔线不算） */
function firstLine(text: string | undefined): string | null {
  if (!text) return null;
  return text.split('\n').map((l) => bare(l)).find((l) => l && !/^[-—]+$/.test(l)) ?? null;
}

export function parseTopicCard(body: string): TopicCardFields | null {
  const buckets: Partial<Record<Key, string[]>> = {};
  let current: Key | null = null;
  for (const raw of body.split('\n')) {
    if (/^\s*#{1,4}\s/.test(raw)) continue; // 标题行
    const f = fieldOf(raw);
    if (f) {
      current = f.key;
      (buckets[current] ??= []).push(f.rest);
      continue;
    }
    if (current && raw.trim()) (buckets[current] ??= []).push(raw);
  }
  const get = (k: Key) => (buckets[k] ? buckets[k]!.join('\n').trim() : undefined);

  const roleText = get('role') ?? '';
  const role = roleText.match(/流量型|人设型|变现型/)?.[0] ?? null;
  const purposeFromRole = firstLine(roleText)?.replace(/^(流量型|人设型|变现型)\s*[，,。、：:—\-｜|]*\s*/, '') || null;

  const tacticText = firstLine(get('tactic')) ?? '';
  // 计名、结构名到第一个标点为止（「36计·第5计 对比法：两件同价…」只取「对比法」）
  const t36 = tacticText.match(/36\s*计\s*[·・.]?\s*第\s*(\d+)\s*计\s*([^\s，,。；;：:（(]{1,8})/);
  const t4 = tacticText.match(/四大脚本\s*[·・.]?\s*([^\s，,。；;：:（(]{2,12})/);
  const tactic = t36 ? `第 ${t36[1]} 计 ${t36[2]}` : t4 ? `四大脚本 · ${t4[1]}` : null;

  const elementsHead = (firstLine(get('elements')) ?? '').split(/[｜|]/)[0];
  const elements = VIRAL_ELEMENTS.map((e) => e.name.replace(/选题$/, '')).filter((n) => elementsHead.includes(n));

  const hookText = firstLine(get('hook'));
  const hook = hookText && !/不需要|不生成/.test(hookText) ? hookText : null;

  const fields: TopicCardFields = {
    role,
    tactic,
    elements,
    purpose: firstLine(get('task')) || purposeFromRole,
    hook,
    structure: firstLine(get('structure')),
    ending: firstLine(get('ending')),
  };
  // 四格至少认出两格才算拆得出来；否则卡片几乎是空的，不如看原文
  const filled = [fields.purpose, fields.hook, fields.structure, fields.ending].filter(Boolean).length;
  return filled >= 2 ? fields : null;
}
