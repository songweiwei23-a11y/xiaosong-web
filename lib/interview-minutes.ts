/**
 * 前采纪要（2026-11-22 产品方：录音转文字要像会议纪要一样识别、整理成编导前采，再建档）。
 *
 * 流程：原文 →（1）清洗转写：去时间戳、口癖，把「说话人1 00:01:23」这类标记变成「说话人1：」
 *           →（2）分段整理：每段约 2 万字交给模型，按固定的十个话题整理成条目，每条带客户原话
 *              → 程序合并各段、去重（不再调一次模型汇总，省钱、也不会在汇总时丢原话）
 *           →（3）从纪要提取档案字段（lib/interview-import 的 buildExtractionPrompt）。
 *
 * 和提取同样的硬规则：只整理原文说过的；每条的「原话」必须能在原文里找到，找不到标「待核对」；
 * 手机号、身份证号这类不留。
 */
import { evidenceInSource, extractJson, scrubSensitive } from './interview-import';

// ---------------------------------------------------------------- 1. 清洗转写

/** 时间点：00:01、0:01:23、01:02:03.456、00:01:23,500 */
const TIME = String.raw`\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?`;
/**
 * 一整行只有「说话人 + 空格 + 时间」（飞书妙记、讯飞听见、通义听悟导出常见），说话人最多 12 个字。
 * 说话人和时间之间必须有空格或括号，避免把「我们一般10:30开门」这类正文当成标记；
 * 「早上 6:00」这类时间说法也不算说话人。
 */
const SPEAKER_HEADER = new RegExp(String.raw`^\s*[\[【(（]?\s*([^\s\d:：\[\]【】()（）][^:：\[\]【】()（）]{0,11}?)(?:\s+|\s*[\]】)）]\s*)[\[【(（]?\s*${TIME}\s*(?:[-–~]\s*${TIME})?\s*[\]】)）]?\s*$`);
const TIME_WORDS = /^(?:早上|上午|中午|下午|晚上|凌晨|傍晚|夜里|每天|周[一二三四五六日天]|今天|明天|昨天)/;
/** 行首的时间戳：[00:00:05]、00:00:05、(00:05) */
const LEADING_TIME = new RegExp(String.raw`^\s*[\[【(（]?\s*${TIME}\s*(?:[-–~>]+\s*${TIME})?\s*[\]】)）]?\s*`);
/** 行首「说话人：」 */
const INLINE_SPEAKER = /^\s*((?:说话人|发言人|讲话人|Speaker|speaker|SPK|spk)\s*\d{1,2}|[^\s:：，。,.!！?？]{1,8})\s*[:：]\s*/;
/** 单独成词的口癖：嗯、呃、额、唔（后面跟标点或空白时才删，「嗯好」这类不动） */
const FILLERS = /(^|[，。！？、,.!?\s])(?:嗯+|呃+|额+|唔+|啊{2,})(?=[，。！？、,.!?\s]|$)[，,、]?/g;
/** 结巴重复：「那个那个」「就是就是」「然后然后」 */
const STUTTER = /(那个|就是|然后|这个|我们|其实|反正)(?:\1)+/g;

export interface CleanedTranscript {
  text: string;
  /** 认出了说话人标记（之后让模型分辨谁是编导、谁是客户） */
  speakers: string[];
  /** 删掉的时间戳个数，页面上告诉编导 */
  timestamps: number;
}

export function cleanTranscript(raw: string): CleanedTranscript {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const out: { speaker: string; text: string }[] = [];
  const speakers = new Set<string>();
  let current = '';
  let timestamps = 0;
  for (const line of lines) {
    const header = line.match(SPEAKER_HEADER);
    if (header && !/[，。！？,.!?]/.test(header[1]) && !TIME_WORDS.test(header[1].trim())) {
      // 「说话人 1」「说话人1」统一成没有空格的写法：分段整理时模型会两种都写，合并后重复（2026-11-22 真实验收）
      current = header[1].replace(/\s+/g, '');
      speakers.add(current);
      timestamps++;
      continue;
    }
    let text = line;
    if (LEADING_TIME.test(text)) { text = text.replace(LEADING_TIME, ''); timestamps++; }
    let speaker = current;
    const inline = text.match(INLINE_SPEAKER);
    if (inline && (/(?:说话人|发言人|讲话人|speaker|spk)/i.test(inline[1]) || speakers.has(inline[1]))) {
      speaker = inline[1].replace(/\s+/g, '');
      speakers.add(speaker);
      current = speaker;
      text = text.slice(inline[0].length);
    }
    text = text.replace(FILLERS, '$1').replace(STUTTER, '$1').replace(/[ \t]{2,}/g, ' ').trim();
    if (!text) continue;
    const last = out[out.length - 1];
    // 同一个人连着说的几行并成一段，省字也好读
    if (last && speaker && last.speaker === speaker) last.text += text;
    else out.push({ speaker, text });
  }
  const text = out.map(({ speaker, text }) => (speaker ? `${speaker}：${text}` : text)).join('\n');
  return { text: text.replace(/\n{3,}/g, '\n\n').trim(), speakers: [...speakers], timestamps };
}

// ---------------------------------------------------------------- 2. 分段整理

export interface MinutesSectionSpec { key: string; title: string; hint: string }

/** 前采纪要的十个话题（顺序就是纪要里的顺序） */
export const MINUTES_SECTIONS: MinutesSectionSpec[] = [
  { key: 'basics', title: '基本信息', hint: '店名或账号、行业、城市、开了多久、门店规模、团队人数' },
  { key: 'founder', title: '老板与团队经历', hint: '怎么入行、做了多少年、在哪里做过、关键转折、做事方式' },
  { key: 'products', title: '产品、服务与价格', hint: '招牌品、在卖的品类、做法工艺、价格带、套餐' },
  { key: 'customers', title: '顾客与口碑', hint: '谁来买、为什么来、回头客、好评差评、常被问的问题' },
  { key: 'business', title: '经营情况与数据', hint: '客流、营业额、渠道、淡旺季、正在遇到的难题；数字只写原话里说到的' },
  { key: 'stories', title: '故事与可用素材', hint: '具体发生过的事、难忘的客人、转折，能拍成内容的经历' },
  { key: 'quotes', title: '金句原话', hint: '客户说的有个性、能直接用进视频的话，原样摘录' },
  { key: 'scenes', title: '可拍场景与资源', hint: '能拍的地方、物件、流程，谁愿意出镜，拍摄条件' },
  { key: 'taboos', title: '顾虑与禁忌', hint: '不想拍什么、不能说什么、担心什么' },
  { key: 'unclear', title: '待核实', hint: '说得含糊、前后矛盾、需要回访确认的地方' },
];

export interface MinutesItem {
  /** 编导看得懂的一句整理 */
  text: string;
  /** 客户原话（原样摘录） */
  quote: string;
  /** 原话在原文里找不到 → 待核对 */
  unverified: boolean;
}

export interface InterviewMinutes {
  /** 说话人 → 身份（编导 / 客户 / 其他），模型认的 */
  speakers: Record<string, string>;
  sections: { key: string; title: string; items: MinutesItem[] }[];
  /** 分了几段整理 */
  segments: number;
}

/** 每段最多这么多字：留足模型输出和系统提示词的空间 */
export const MINUTES_SEGMENT_CHARS = 20_000;

/** 按段落切，尽量不把一个人的一段话切开；单段太长时按句号再切 */
export function segmentTranscript(text: string, max = MINUTES_SEGMENT_CHARS): string[] {
  if (text.length <= max) return [text];
  const units = text.split(/\n+/).flatMap((p) => (p.length <= max ? [p] : p.match(new RegExp(`[^。！？!?]{1,${max}}[。！？!?]?`, 'g')) ?? [p]));
  const segments: string[] = [];
  let buf = '';
  for (const unit of units) {
    if (buf && buf.length + unit.length + 1 > max) { segments.push(buf); buf = ''; }
    buf = buf ? `${buf}\n${unit}` : unit;
  }
  if (buf) segments.push(buf);
  return segments;
}

export function buildMinutesPrompt(segment: string, index: number, total: number, speakers: string[]): string {
  const sections = MINUTES_SECTIONS.map((s) => `- ${s.key}（${s.title}）：${s.hint}`).join('\n');
  return `【任务：整理前采纪要】这一次不写文案、不做分析，只把编导和客户的前采对话整理成纪要。
${total > 1 ? `这是整份记录的第 ${index + 1} / ${total} 段，只整理这一段里说到的内容。\n` : ''}
下面是录音转写或聊天记录，可能有口语、错别字、语音识别错误${speakers.length ? `；说话人标记有：${speakers.join('、')}` : ''}。

## 规则（必须遵守）
1. 先认清谁是编导（提问、引导的一方）、谁是客户（商家、老板、博主等被采访的一方）。编导的提问和猜测不算客户信息，除非客户明确认同。
2. **只整理原文里说到的**，不推测、不按行业常识补；数字、年限、价格只照原话写，没说的不写。
3. 每条 text 用一句编导看得懂的话写清这件事（去掉口癖和重复）；quote 从原文里**原样复制**客户说的那一小段（不超过 60 字），证明出处。原文里的双引号一律换成「」。
4. 同一件事只写一次，归到最合适的话题下；一个话题没内容就给空数组。
5. 语音识别明显错的字可以在 text 里按意思改正，但 quote 保持原样。
6. 手机号、微信号、身份证号、详细门牌地址一律不写。

## 话题（key 必须一字不差）
${sections}

## 输出格式
只输出一个 JSON 对象，不要任何解释、不要 Markdown 代码块：
{"speakers":{"说话人标记":"编导/客户/其他"},"sections":{"话题key":[{"text":"…","quote":"原文片段"}]}}

## 前采记录（到"前采记录结束"为止）
${segment}
前采记录结束`;
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);
const plain = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

/** 解析一段的整理结果；原话对不上原文的标待核对。解析不了抛错，由调用方重试或跳过这一段 */
export function parseMinutes(raw: string, segment: string): InterviewMinutes {
  const data = extractJson(raw) as { speakers?: unknown; sections?: unknown };
  if (!data || typeof data !== 'object' || !data.sections || typeof data.sections !== 'object') throw new Error('没有 sections');
  const speakers: Record<string, string> = {};
  if (data.speakers && typeof data.speakers === 'object') {
    for (const [k, v] of Object.entries(data.speakers as Record<string, unknown>)) {
      const role = plain(v);
      const label = k.replace(/\s+/g, '');
      if (label && role) speakers[clip(label, 12)] = clip(role, 8);
    }
  }
  const src = data.sections as Record<string, unknown>;
  const sections = MINUTES_SECTIONS.map(({ key, title }) => {
    const rows = Array.isArray(src[key]) ? (src[key] as unknown[]) : [];
    const items = rows.flatMap((row) => {
      const r = (row && typeof row === 'object' ? row : { text: row }) as { text?: unknown; quote?: unknown };
      const text = clip(scrubSensitive(plain(r.text)), 200);
      if (text.length < 2) return [];
      const quote = clip(scrubSensitive(plain(r.quote)), 120);
      return [{ text, quote, unverified: !quote || !evidenceInSource(quote, segment) }];
    });
    return { key, title, items };
  });
  return { speakers, sections, segments: 1 };
}

const signature = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '');

/** 各段的纪要按话题拼起来；同一句整理或同一句原话只留一次 */
export function mergeMinutes(parts: InterviewMinutes[]): InterviewMinutes {
  const speakers: Record<string, string> = {};
  for (const p of parts) for (const [k, v] of Object.entries(p.speakers)) speakers[k] ??= v;
  const sections = MINUTES_SECTIONS.map(({ key, title }) => {
    const seen = new Set<string>();
    const items: MinutesItem[] = [];
    for (const p of parts) {
      for (const item of p.sections.find((s) => s.key === key)?.items ?? []) {
        const keys = [signature(item.text), item.quote ? 'q:' + signature(item.quote) : ''].filter(Boolean);
        if (keys.some((k) => seen.has(k))) continue;
        keys.forEach((k) => seen.add(k));
        items.push(item);
      }
    }
    return { key, title, items };
  });
  return { speakers, sections, segments: parts.reduce((n, p) => n + p.segments, 0) };
}

export function minutesItemCount(m: InterviewMinutes): number {
  return m.sections.reduce((n, s) => n + s.items.length, 0);
}

/** 纪要的 Markdown：给编导看、复制、存档，也是下一步提取档案的输入 */
export function renderMinutes(m: InterviewMinutes): string {
  const who = Object.entries(m.speakers).map(([k, v]) => `${k}＝${v}`).join('，');
  const body = m.sections.filter((s) => s.items.length).map((s) => [
    `## ${s.title}`,
    ...s.items.map((i) => `- ${i.text}${i.quote ? `（原话：「${i.quote}」）` : ''}${i.unverified ? '【待核对】' : ''}`),
  ].join('\n'));
  return ['# 前采纪要', who ? `说话人：${who}` : '', ...body].filter(Boolean).join('\n\n');
}
