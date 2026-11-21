/**
 * 选题一批的条数够不够（2026-10-27）：模型偶尔只写到一半或少写几条，要自动补一次。
 * 数条数用选题库的拆分规则（lib/topic-library），和保存、列表用的是同一套。
 */

import { splitTopicSections, topicKey } from '@/lib/topic-library';

export function countTopicsIn(markdown: string): number {
  return splitTopicSections(markdown).length;
}

/**
 * 数量不足时保留第一批已展示的正文，只从补写结果追加新的条目。
 * 绝不以第二批整段覆盖第一批，避免用户已经读到的好题被静默换掉。
 */
function mergeTopicBatches(first: string, refill: string, expected: number): string {
  const initial = splitTopicSections(first);
  const known = new Set(initial.map((section) => topicKey(section.title)));
  const additions = splitTopicSections(refill).filter((section) => {
    const key = topicKey(section.title);
    if (!key || known.has(key)) return false;
    known.add(key);
    return true;
  });
  const need = Math.max(0, expected - initial.length);
  if (!need || !additions.length) return first;
  return [first.trim(), ...additions.slice(0, need).map((section) => `## 选题${initial.length + additions.indexOf(section) + 1}：${section.title}\n${section.body}`.trim())]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * 条数不够就补写一次。已生成的选题原文永远保留；补写仅追加缺少的条目。
 */
export async function completeBatch(first: string, expected: number, again: () => Promise<string>): Promise<string> {
  if (countTopicsIn(first) >= expected) return first;
  try {
    const second = await again();
    const merged = mergeTopicBatches(first, second, expected);
    return countTopicsIn(merged) > countTopicsIn(first) ? merged : first;
  } catch (error) {
    console.warn('选题条数不足，自动补写没有成功，保留第一次的结果', error);
    return first;
  }
}
