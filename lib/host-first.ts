/**
 * 出镜人自己讲（2026-11-22 产品方）：选题、脚本默认由出镜人（账号 IP 本人）自己讲、自己做，不去采访。
 *
 * 线上现象：内容规划 → 选题 → 脚本这条链上，选题和脚本总在「街头采访老板」「问路人」，脚本写成主持人主问 + 受访者按现场回答。
 * 查到的来源（都已改掉，这里是唯一的口径）：
 *   1. 方向卡的「证据/待取材」一栏提示写「待观察/待采访/待实测：问谁」，模型每张卡都写「待采访：街头问本地老板……」；
 *   2. 方向种子把这一栏标成「不能改」带进选题，选题只能照着去采访；
 *   3. 选题、脚本的【采访落地】模板看到正文里有「采访」两个字就自动启用（那是 AI 写的方向卡，不是用户要求）；
 *   4. 选题格式、选题策划器、脚本方法里多处写着「采访稿要给可直接问出口的问题」「采访是可选方式」；
 *   5. 「流量型」说明里把 36 计的街头采访、整蛊反转、地域差异列成结构例子，四大脚本链的脚本也拿到了；
 *   6. 「反差」元素说明里写着地域差异算反差，选题自己加上「郑州老板 vs 南乐老板」的两地对比。
 * 用户本轮自己明确要求采访、街访，或在 36 计里亲手选了街头采访时，照用户的来。
 */

import { SCRIPT_HOST_LINE } from './script-full-copy';

const HOST_FIRST_HEAD = [
  '【出镜人自己讲】这个账号的内容默认由出镜人（账号 IP 本人）自己讲、自己做：自己出镜口播，自己演示、实测，翻自己的记录和后台，复盘自己经手过的真实事情。',
  '- 不安排街头采访、街访、随机问路人、找老板或顾客提问、请别人出镜讲述，不写主持人主问、受访者回答占位；前面材料（方向卡、选题、历史稿）里写着「待采访」「街头问老板」的，一律改成出镜人自己能拍到的证据，不照着去采访。',
];
const HOST_FIRST_TAIL = '- 不自动做两地（比如外地和本地）、两类人的对照；地名只用来说明讲给谁听、在哪拍。用户明确要求对比时才对比。';

/** 默认规则（拼在提示词末尾，压过前面材料里的采访安排） */
export const HOST_FIRST_RULE = [
  ...HOST_FIRST_HEAD,
  '- 要讲别人的情况时，由出镜人讲自己真实接触过的经历（没有就写成提问或待核实，不编人、不编原话）；开头不写「这两天问了几个老板」「在街上做了个实验」这类没发生过的事。',
  HOST_FIRST_TAIL,
].join('\n');

/**
 * 脚本生成用的版本（2026-11-22 产品方）：脚本是 IP 照着念的完整文案，讲别人的事按典型场景写成示范情节，
 * 不再「写成提问或待核实」——那句拼在提示词最末尾，是脚本案例段全变成占位的主因之一。见 lib/script-full-copy。
 * 脚本一律走这一版：用户要了采访也不写受访者占位（产品方：真去采访拍不了，也不这么做）。
 */
export const HOST_FIRST_RULE_SCRIPT = [...HOST_FIRST_HEAD, SCRIPT_HOST_LINE, HOST_FIRST_TAIL].join('\n');

/** 板块对应的出镜人规则 */
export function hostFirstRuleFor(taskType: string): string {
  return taskType === '脚本生成' ? HOST_FIRST_RULE_SCRIPT : HOST_FIRST_RULE;
}

/** 方向卡「证据/待取材」一栏的写法（替代原来的「待观察/待采访/待实测：问谁」） */
export const HOST_FIRST_EVIDENCE = '出镜人自己拿得出来的证据：亲自演示、实测、翻自己的记录和后台、讲自己经手过的真实事例；还没有的写「待实测/待整理：拍什么、怎么做」，不安排采访、街访或去问别人';

const ASK_INTERVIEW = /(?:采访|街访|街采|访谈|问问路人|随机问|路人(?:采访|问答))/u;
const DENY_INTERVIEW = /(?:不要|不用|不想|不做|别|不去|无需|不需要|不拍|不搞|禁止|避免)[^，。；;\n]{0,6}(?:采访|街访|街采|访谈|问路人)/u;

/**
 * 用户自己有没有明确要采访。只看用户本人写的话（目的、想法、补充要求、个人要求），
 * 不看 AI 写的方向卡、选题、历史稿——那些正是把采访带进来的源头。
 */
export function userAskedInterview(userWords: (string | null | undefined)[], tactic?: string | null): boolean {
  if (tactic && /采访|街访/.test(tactic)) return true;
  const text = userWords.filter((x): x is string => typeof x === 'string' && !!x.trim()).join('\n');
  if (!text || DENY_INTERVIEW.test(text)) return false;
  return ASK_INTERVIEW.test(text);
}

/** 拼在提示词里的一段：用户要了采访就不拼 */
export function hostFirstBlock(userWords: (string | null | undefined)[], tactic?: string | null): string {
  return userAskedInterview(userWords, tactic) ? '' : '\n\n' + HOST_FIRST_RULE;
}

/** 哪些板块默认出镜人自己讲（服务端统一拼） */
export const HOST_FIRST_TASKS = new Set(['创作方向', '内容规划', '选题策划', '脚本生成', '分镜脚本', '开篇钩子', '标题封面']);

/** 一段文字里是不是安排了采访（方向卡、选题的证据和推进栏用） */
export function plansInterview(text: string): boolean {
  return /(?:待采访|街头采访|街访|街采|采访(?:一下|几位|几个|本地|老板|店主|路人|顾客)|随机问|问(?:一?问)?(?:几个|几位|本地|街上的?)?(?:老板|店主|路人|顾客)|找(?:几个|几位)?(?:老板|路人|顾客)(?:聊|问))/u.test(text);
}
