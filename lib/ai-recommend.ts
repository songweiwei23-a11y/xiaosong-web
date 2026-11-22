/**
 * 「AI 推荐」的统一口径（2026-10-06 产品方）。
 *
 * 编导选「AI 推荐」或者什么都没选，要的是质量最好的结果，不是一个保守的默认值。
 * 原来各板块在这种时候偷偷填 60 秒、拿 60 秒的范例给模型看、按平台写死时长——模型照着压缩内容。
 * 现在：编导选了什么就按什么来；没选 / 选了 AI 推荐，就不设上限，先保证内容精彩。
 * 成片偏长没关系，编导可以自己去审稿优化里缩。
 */
export const AI_LENGTH_RULE = '内容精彩优先，时长权重低于内容：先保证内容讲透、讲精彩——该有的情节、细节、对话、情绪转折一个不少，不为了短而压缩或删减；时长只是次要参考，不凑长、不注水；讲完就收。最后偏长没关系，编导会自己去审稿优化里缩';

/** 范例只学结构，不学长度 */
export const EXAMPLE_LENGTH_NOTE = '范例有多长不代表这条要多长，时长按本条的设置和内容需要来';

/** 口播按每秒约 5 个字估算（与审稿、质检的口径一致） */
export const SPEECH_CHARS_PER_SECOND = 5;

/**
 * 时长的秒数区间：「15-30秒」→ 15～30；「3-5分钟」→ 180～300；「90秒」→ 90～90；
 * 「1分30秒」「1分钟30秒」「1.5分钟」→ 90（2026-11-22：原来「1分30秒」只认到「30秒」，口播目标少了三分之二）。
 * 取不到数字返回 null。
 */
export function durationRangeSeconds(duration: string): { lo: number; hi: number } | null {
  const d = duration.replace(/\s+/g, '');
  const mixed = d.match(/(\d+(?:\.\d+)?)分(?:钟)?(\d+(?:\.\d+)?)秒/);
  if (mixed) {
    const n = Number(mixed[1]) * 60 + Number(mixed[2]);
    return { lo: n, hi: n };
  }
  const m = d.match(/(\d+(?:\.\d+)?)(?:[-~～至到](\d+(?:\.\d+)?))?(秒|分钟|分)/);
  if (!m) return null;
  const unit = m[3] === '秒' ? 1 : 60;
  const a = Number(m[1]) * unit;
  const b = Number(m[2] ?? m[1]) * unit;
  return { lo: Math.min(a, b), hi: Math.max(a, b) };
}

/** 「15-30秒」取上限 30；「3分钟」取 180；「1分30秒」取 90；取不到数字返回 null */
export function durationCeilingSeconds(duration: string): number | null {
  return durationRangeSeconds(duration)?.hi ?? null;
}

/**
 * 时长口径（2026-10-11 产品方：效果最佳优先；编导设了时长就按它写，没设就内容优先、时长权重更低）。
 * - 编导明确设了时长：严格按它写，给出口播字数上限；超了就删次要的铺垫和细节，不因为「讲精彩」就超时。
 * - 没设（空、「AI推荐」「AI自行推断」）：内容精彩优先，时长只是次要参考。
 */
/**
 * 脚本生成选「AI 推荐」或没选时的时长。
 * 2026-11-08 产品方：实际用下来「按内容讲完为止」（11-01）写得都很短；正常情况一定要守住默认时长——
 * 回到页面上写的「默认 1 分 30 秒～1 分 40 秒」，口播约 450～500 字，写短了服务端会按原稿补足（lib/script-repair）。
 * 只给脚本生成用；审稿、二创还是 AI_LENGTH_RULE 的口径。
 */
export const AI_SCRIPT_DEFAULT_DURATION = '90-100秒';
export const AI_SCRIPT_TARGET_TEXT = '默认 1分30秒～1分40秒（口播约 450～500 字）';
/**
 * 先分段定字数再写（2026-11-22 产品方：字数实打实，要多少秒就写出对应字数）。
 * 模型一口气写，字数全凭感觉，常常差一半；先在策略卡里把每段要写多少字定下来、合计落在区间内，再按段写，最准。
 */
export function lengthPlanRule(lo: number, hi: number): string {
  return `字数做法：先在第1步策略卡里写一行「分段字数」，把选题设计的每一段（开场、每个案例或情节、拆解、总结、结尾）各写多少字定下来，合计落在 ${lo}～${hi} 字；第2步按这个分配逐段写满，写完逐段数过再交。只数出镜人念出来的字，标点、段落名不算`;
}

export const AI_SCRIPT_LENGTH_RULE = `默认时长 1分30秒～1分40秒：口播约 450～500 字，不少于 450 字（写完数过字再交）。选题设计的每个节点、关键画面都讲到、拍到，该有的情节、细节、对话、情绪转折写足；字数不够就把已有的情节、画面、对话写细，不注水、不重复；也不明显超过 500 字。${lengthPlanRule(450, 500)}`;

/**
 * 脚本第 2 步口播的目标字数：没设或 AI 推荐用默认时长；取不到秒数返回 null。
 * 区间时长（「3-5分钟」「90-100秒」）按区间两头算；单个时长下限取 90%。
 */
export function scriptSpokenTarget(duration: string | null | undefined): { lo: number; hi: number; duration: string } | null {
  const d = (duration ?? '').trim();
  const eff = !d || /AI/.test(d) ? AI_SCRIPT_DEFAULT_DURATION : d;
  const range = durationRangeSeconds(eff);
  if (!range) return null;
  const hi = Math.round(range.hi * SPEECH_CHARS_PER_SECOND);
  const lo = range.lo < range.hi ? Math.round(range.lo * SPEECH_CHARS_PER_SECOND) : Math.round(hi * 0.9);
  return { lo, hi, duration: eff };
}

/**
 * 脚本生成的时长规则：
 * - 选「AI 推荐」或没选：按默认时长 1分30秒～1分40秒（AI_SCRIPT_LENGTH_RULE）；
 * - 编导设了时长：严格按设定写（durationRule 的口径），口播字数在设定时长的 90%～100% 之间，
 *   不明显短于设定，也不超出。两种情况写短了、写长了，服务端都会按原稿修一次（lib/script-repair）。
 */
export function scriptLengthRule(duration: string | null | undefined): string {
  const d = (duration ?? '').trim();
  if (!d || /AI/.test(d)) return AI_SCRIPT_LENGTH_RULE;
  const target = scriptSpokenTarget(d);
  if (!target) return durationRule(d);
  return `${durationRule(d)}。同时不短于 ${d}：口播 ${target.lo}～${target.hi} 字，不少于 ${target.lo} 字，内容讲到这个长度。${lengthPlanRule(target.lo, target.hi)}`;
}

export function durationRule(duration: string | null | undefined): string {
  const d = (duration ?? '').trim();
  if (!d || /AI/.test(d)) return AI_LENGTH_RULE;
  const sec = durationCeilingSeconds(d);
  const budget = sec ? Math.round(sec * SPEECH_CHARS_PER_SECOND) : null;
  return `严格按 ${d} 写${budget ? `：口播约每秒 ${SPEECH_CHARS_PER_SECOND} 个字，${d}的口播不超过约 ${budget} 字` : ''}。超出就删次要的铺垫、重复和细节，保住最精彩的那部分；不因为要讲精彩就超时，也不为写满而注水`;
}
