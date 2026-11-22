/**
 * 「按资料修正」（2026-10-05 质量整改）：结果下面列出了几处没有出处的说法（lib/quality-checks 的 unsupportedFacts），
 * 用户点一下，只改这几句——删掉编出来的数字、见证、承诺，或换成不带数字的说法，或用【待确认：…】占位；其余一字不动。
 * 改完程序再核对一遍；没被标出的句子大多被改了就不采用，防止它借机重写全文。
 * 接口 app/api/fact-fix；页面 components/workspace/FactCheckNotice。
 */
import { sentences } from './preferences';
import { creationSettingsBlock } from './creation-settings';
import type { CreationContext } from './creation-flow';
import { createRateLimiter } from './rate-limit';

export const FACT_FIX_MAX_CHARS = 20_000;
export const FACT_FIX_CONTEXT_MAX_CHARS = 20_000;

/**
 * 生成完成后由服务端自动修正（app/api/dify/stream）。和页面上「按资料修正」的自动通道共用同一个额度：
 * 每人每天 20 次。每次修正要多调一次模型，成本已算进会员测算，所以封顶。返回 true 表示已经用完。
 */
export const autoFactFixLimited = createRateLimiter(24 * 3600_000, 20);

/**
 * 生成后会自动查「出处」的板块。审稿优化也在其中（2026-10-11 企业商用检测：审稿稿里编出了客人原话、作息），
 * 但它的「已知素材」要把原稿算进去：原稿里写过的说法不是编的，只查审稿时新加进去的。
 */
export const FACT_AUTO_FIX_TASKS = new Set([
  '脚本生成', '分镜脚本', '标题封面', '开篇钩子', '跨行业二创', '选题策划', '起号方案', '创作方向', '内容规划', '审稿优化',
  // 2026-10-11 复测：定位类、简报、行业建议、知识库、成交理由、拆解也编了百分比、价格、客户故事，原来没有出处检查
  '知识库查询', '账号定位', '商业定位', '内容定位', '创作简报', '行业建议', '成交理由', '拆解爆款',
]);

/** 明确主题与受众也是核对依据；AI 执行稿不作为事实证明。 */
export function factCheckCreationSource(context?: CreationContext): string {
  const s = context?.settings;
  return [context?.originContent, s?.userIntent, s?.topic, s?.direction, s?.audience, s?.industry]
    .filter(Boolean).join('\n');
}

/** 修正同样承接用户原意，放在账号通用背景之前，防止修正成另一条内容。 */
export function buildFactFixContext(context?: CreationContext, accountContext = ''): string {
  const intent = creationSettingsBlock(context?.settings ?? {});
  const source = factCheckCreationSource(context);
  return [intent, source && `【本条用户原始材料与要求】\n${source}`, accountContext]
    .filter(Boolean).join('\n\n').slice(0, FACT_FIX_CONTEXT_MAX_CHARS);
}
/** 没被标出的句子至少要原样留下这个比例 */
export const FACT_FIX_MIN_KEPT = 0.8;

export function buildFactFixPrompt(p: { text: string; issues: string[]; context?: string; spoken?: boolean }): string {
  const ctx = p.context?.trim() ? `【本条创作原意、用户材料与账号背景】\n${p.context.trim().slice(0, FACT_FIX_CONTEXT_MAX_CHARS)}\n\n` : '';
  /*
   * spoken（脚本生成，2026-11-22 产品方）：脚本是 IP 照着念的完整文案（lib/script-full-copy）。
   * 原来的改法会把编的数字换成【待确认】、把故事删成占位，口播被改得念不下去、字数也掉下来。
   */
  if (p.spoken) return `【高阶自由对话】${ctx}【任务】下面是一份给出镜人照着念的短视频脚本，有几处说法在账号资料和素材里找不到出处。**只改这几处**，其余内容一个字都不要动。

【要改的几处】
${p.issues.map((i, n) => `${n + 1}. ${i}`).join('\n')}

【怎么改：改完的句子还要能直接念，不留任何占位】
- 核对提醒可能误判：按行业常见情况写的示范情节、顾客提问、对话本来就是这份脚本要的，提示误报的句子保持原样。
- 编出来的价格、百分比、人数、年限：去掉精确数字，换成能念出口的说法（「3000 块一个月」→「几千块一个月」，「90% 的人」→「不少人」），句子其余部分照旧。
- 编出来夸产品的顾客好评（「客人都说你家最好吃」）：改成出镜人自己的话（「我自己最常推荐……」）。
- 老板没说过的经营承诺（送、包、保证、打折）：删掉这半句，让句子仍然通顺。
- 编出来的个人经历、作息、家人：换成不点具体时间、具体家人的说法，意思保留。
- 不写【换成你的……】【待确认】【待核实】【示例】这类占位，不删整段情节，不把对话改成提问。
- 模型自称「自检通过、无编造」这类话：删掉。

【原稿】
${p.text}

【输出】只输出改好后的完整稿子，结构、格式、未被标出的内容保持原样。不要解释你改了什么，不要加开场白，不要用代码块包起来。`;
  return `【高阶自由对话】${ctx}【任务】下面这份稿子里，有几处说法在账号资料和素材里找不到出处。**只改这几处**，其余内容一个字都不要动。

【要改的几处】
${p.issues.map((i, n) => `${n + 1}. ${i}`).join('\n')}

【怎么改，按情况选一种】
- 核对提醒可能误判。县城、返乡、评论区等普通词不是具体地名；用户已给出的主题、人群、立场和限制必须保留，不能把具体主题泛化成“这个选择”，不能把讨论改成促销。提示误报或已有用户材料依据的句子保持原样。
- 编出来的价格、百分比、分店数、获奖：删掉数字，换成不带数字的说法（「人均 68 元」→「价格很亲民」，「90% 的人」→「不少人」）
- 编出来的顾客见证（「有位顾客说……」「很多客人都说……」）：删掉，或改成老板自己的话（「我自己最常推荐……」）
- 老板没说过的经营承诺（送、包、保证、打折）：删掉
- 用户尚未提供采访素材却写成「问了一圈/采访了/发现大家都…」的采访经历：标题和开头改成准备验证的问题或准备去问的行动，删掉已获答案、人数和发现；保留原主题、具体主问题、追问、前后比较与取材安排。
- 被标出的预设采访结果（如“每家答案不一样”“有人说回暖有人说冷清”“店里突然安静下来”）：没有原始用户实录支持时改成问题或待验证行动，不能只加“采访后可用”就继续预写事实，也不要移到另一处。
- 确实需要具体数字的地方：用【待确认：这里填……】占位，让用户自己填
- 模型自称「自检通过、无编造」这类话：删掉
- 账号背景里有对应事实的：改成背景里的说法

【原稿】
${p.text}

【输出】只输出改好后的完整稿子，结构、格式、未被标出的内容保持原样。标题被标为虚假经历时也要改成待验证的问题。不要解释你改了什么，不要加开场白，不要用代码块包起来。`;
}

const norm = (s: string) => s.replace(/[\s\p{P}\p{S}]/gu, '');

/** 标出来的几处，取「」里的原句片段，按标点切成小段，用来认出原稿里哪几句是允许改的 */
function flaggedParts(issues: string[]): string[] {
  return issues.flatMap((i) => [...i.matchAll(/「([^」]+)」/g)].map((m) => m[1]))
    .flatMap((s) => s.split(/[，。！？、；：,.!?;:#…\n]+/))
    .map(norm)
    .filter((s) => s.length >= 3);
}

/**
 * 改动是不是超出了「那几句」：原稿里没被标出的句子，改完至少要原样留下 80%。
 * 不能用「改动超过一半」：稿子短、编的多时，正当的修正本来就要改掉一大半（2026-10-05 真实模型实测被误拒）。
 */
export function fixTooBig(before: string, after: string, issues: string[]): boolean {
  const parts = flaggedParts(issues);
  const unflagged = sentences(before).filter((s) => {
    const n = norm(s);
    return n.length > 0 && !parts.some((p) => n.includes(p) || p.includes(n));
  });
  if (!unflagged.length) return false;
  const out = norm(after);
  const kept = unflagged.filter((s) => out.includes(norm(s))).length;
  return kept / unflagged.length < FACT_FIX_MIN_KEPT;
}
