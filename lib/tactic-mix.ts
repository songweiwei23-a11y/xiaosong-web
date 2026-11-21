/**
 * 36 计与四大脚本的搭配比例（创作方向、内容规划共用）——全站唯一出处。
 *
 * 【为什么要有】36 计和四大脚本都只是把内容拍出来的形式，编导要能自己定比例：
 * 全 36 计、全四大脚本，或者中间任意一个数。比例对所有目的都生效。
 * 大流量由人、货、场、三有和爆款元素决定（见 lib/content-roles 的 BIG_TRAFFIC_STANDARD），不由比例决定。
 *
 * 比例 0 = 全部用 36 计，提示词与原来逐字相同。
 */

/** 滑条的步长：每 10 个点一档 */
export const DIRECTION_DESIGN_RULE = '先结合行业、账号阶段、目标人群和当下目的，盘点能亲自拍到的人、物、服务过程和有授权的案例。流量型说清陌生人为什么停留，设计一个可由镜头兑现的主爆款元素，可叠加有独立证据的辅助元素；人设型展示能建立信任的行动；变现型用证据回应具体顾虑与成交理由。新号第一条优先让陌生人一看就明白。四大脚本的每种结构都能承担三种目的，每张方向卡只选一个结构，留下多个问题与素材入口供后续选题。';

export const SCRIPT_SHARE_STEP = 10;
export const DEFAULT_SCRIPT_SHARE = 80;

export function routeCounts(total: number, share = DEFAULT_SCRIPT_SHARE) {
  const scripts = Math.round(total * normalizeScriptShare(share) / 100);
  return { scripts, tactics: total - scripts };
}

export const TACTIC_MIX_PRESETS = [
  { id: 'tactic', label: '全用36计', share: 0, hint: '本次全部方向使用 36 计' },
  { id: 'balanced', label: '均衡', share: 50, hint: '一半内容类型用四大脚本的结构，一半用 36 计' },
  { id: 'scripts', label: '全用四大脚本', share: 100, hint: '本次全部方向使用四大脚本搭配爆款元素' },
] as const;

/**
 * 四大脚本的结构名。写进「内容类型」，用的是脚本页认得的名字（脚本类型 + 结构），
 * 下一页 lib/creation-settings 的 settingsFromText 能把它认回脚本类型和结构。
 */
export const SCRIPT_STRUCTURE_NAMES: string[] = [
  '晒过程·火车节', '晒过程·过程展示', '教知识·解题型', '教知识·推荐型', '教知识·案例型', '聊观点·论证型',
  // 2026-10-30 按知识库补齐（短视频脚本创作全案手册 5.2、6.3–6.6、8.5）：揭秘、挑战、测评、事件体验，以及讲故事的四个子类型
  '教知识·揭秘型', '晒过程·挑战型', '晒过程·测评型', '晒过程·事件体验', '讲故事·小有成就型', '讲故事·成功案例型', '讲故事·平凡英雄型', '讲故事·苦难经历型',
];

/** 任何输入都归到 0–100、步长 10 */
export function normalizeScriptShare(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  const stepped = Math.round(n / SCRIPT_SHARE_STEP) * SCRIPT_SHARE_STEP;
  return Math.min(100, Math.max(0, stepped));
}

/**
 * 写进提示词的搭配规则。比例为 0 时返回空串，调用方拼上去就等于没拼。
 */
export function tacticMixRule(share: number): string {
  const s = normalizeScriptShare(share);
  if (s === 0) return '';
  const about = s === 100 ? '全部' : `大约 ${s}%`;
  return `所有方向里，${about}的内容类型写四大脚本的结构名（${SCRIPT_STRUCTURE_NAMES.join('、')}，一字不差），其余写 36 计的计名。` +
    '这个比例不分目的：大流量、人设、变现都按它分，大流量的标准照常要满足。';
}

/** 界面上显示「36 计 X% ｜ 四大脚本 Y%」用 */
export function tacticSplit(share: number): { tactic: number; scripts: number } {
  const scripts = normalizeScriptShare(share);
  return { tactic: 100 - scripts, scripts };
}
