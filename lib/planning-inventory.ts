/**
 * 素材盘点（2026-11-22 同质化整改，「先盘点、再组合、后创作」第一步）。
 *
 * 把这个账号真实拥有的人、货、场、人群时刻整理成清单，交给组合抽样器（lib/planning-matrix）。
 * 原来提示词里写死一份通用主角清单（老板、熟客、供货方、隔壁商户……），每个账号都从它挑，结果跨账号趋同；
 * 现在主角、货、场只从这个账号自己的档案、前采和账号近况里来。
 *
 * 两段：
 *   1. extractInventory：程序从档案各栏直接拆（不调模型），一定有结果；
 *   2. 一次轻量模型补全（inventoryPrompt / parseInventoryReply）：把前采要点、经历这类长句拆成条目。
 *      「已确认」的必须给出档案原文摘录，程序逐条核对，对不上的降为「待取材」——不让盘点本身编东西。
 * 补全结果按档案相关字段的哈希缓存（planning_inventories 表），档案改了才重做；近况每次现读、不进缓存。
 */
import { asText, businessLines } from './profile-summary';
import { readPersonaFacts } from './persona-facts';
import { ROLE_KINDS, roleKindOf } from './planning-roles';
import type { AccountUpdate } from './account-updates';
import type { PlanningInventory, SeedItem, SeedStatus } from './planning-matrix';

export const INVENTORY_VERSION = 'inventory@v1';
const ITEM_MAX = 12;

type Profile = Record<string, unknown>;

/** 盘点用到的档案栏（哈希只看这些，别的栏改了不用重做） */
export const INVENTORY_FIELDS = [
  'persona_facts', 'product_category', 'account_track', 'price_range', 'unique_selling_point', 'competitive_advantage',
  'team_structure', 'target_age', 'target_gender', 'target_occupation', 'target_interests', 'target_region',
  'target_pain_points', 'target_needs', 'fan_common_questions', 'conversion_barriers', 'interview_highlights', 'content_themes',
] as const;

export function inventorySource(profile: Profile): string {
  return INVENTORY_FIELDS.map(k => {
    const v = k === 'persona_facts' ? Object.values(readPersonaFacts(profile[k])).join('；') : asText(profile[k]);
    return v ? `${k}：${v}` : '';
  }).filter(Boolean).join('\n');
}

/** 档案相关字段的哈希（FNV-1a，够用来判断要不要重做） */
export function inventoryHash(profile: Profile): string {
  const text = INVENTORY_VERSION + '\n' + inventorySource(profile);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}

const segments = (v: unknown, max = 24) => asText(v).split(/[\n。；;！!？?、，,]+/u).map(s => s.trim()).filter(s => s.length >= 2 && s.length <= max);

function push(list: SeedItem[], item: SeedItem) {
  const key = item.name.replace(/[^\p{L}\p{N}]/gu, '');
  if (!key || list.length >= ITEM_MAX) return;
  if (list.some(x => x.name.replace(/[^\p{L}\p{N}]/gu, '') === key)) return;
  list.push(item);
}

const PLACE_WORDS = /(门店|店里|店内|店门口|后厨|厨房|操作间|摊位|夜市|菜市场|批发市场|市场|仓库|工厂|车间|工作室|大棚|基地|果园|上门|客户家|施工现场|现场|柜台|直播间|线上|社区|小区|学校门口|写字楼)/gu;
const PERSON_HINT = /(熟客|老顾客|老客|回头客|常客|员工|店员|学徒|伙计|供应商|供货商|供货|菜农|厂家|街坊|邻居|隔壁|同行|家人|爸爸|妈妈|老婆|老公|媳妇|儿子|女儿|合伙人|朋友)([\p{L}]{0,2}?)(?=每|都|也|会|来|说|的|在|是|和|跟|，|,|。|、|；|;|\s|$)/gu;

/** 17 个成交理由（Dify 系统提示词那份）：它们是成交理由，不是货 */
const DEAL_REASON_WORDS = /颜值高|效果好|选择多|有特色|便利性|老板好|服务好|案例多|有面子|性价比|质量好|生意好|好评多|专业强|规模大|稀缺唯一|实在不坑|口碑/u;
/** 同一个地方的不同叫法 */
const PLACE_ALIAS: Record<string, string> = { 店里: '门店', 店内: '门店', 柜台: '门店' };

/** 目标人群写成一个能出镜、能对话的人群名：「25-40岁的上班族」；只有年龄段列表时合并成一个区间 */
export function audienceName(profile: Profile): string {
  const ages = asText(profile.target_age).match(/\d+/g)?.map(Number) ?? [];
  const age = ages.length ? (ages.length === 1 ? ages[0] + '岁' : Math.min(...ages) + '-' + Math.max(...ages) + '岁') : '';
  const gender = asText(profile.target_gender).replace(/不限|均可|都有|男女/g, '').split(/[、，,]/)[0] ?? '';
  const job = asText(profile.target_occupation).split(/[、，,]/)[0] ?? '';
  if (!age && !gender && !job) return '';
  return ((age ? age + '的' : '') + (gender && !job.includes(gender) ? gender : '') + (job || '客人')).slice(0, 20);
}

/** 第一段：程序直接从档案各栏拆（一定有结果，不调模型） */
export function extractInventory(profile: Profile): PlanningInventory {
  const people: SeedItem[] = [];
  const goods: SeedItem[] = [];
  const places: SeedItem[] = [];
  const moments: SeedItem[] = [];
  const persona = readPersonaFacts(profile.persona_facts);
  if (persona.host) push(people, { name: persona.host, kind: '出镜人', status: '已确认' });
  else if (persona.role) push(people, { name: persona.role, kind: '出镜人', status: '已确认' });
  const team = asText(profile.team_structure);
  if (team && !/一人|1人|单人|一个人|个人/.test(team)) push(people, { name: '店里的员工', kind: '员工', status: '待取材' });
  const longText = [persona.story, persona.others, asText(profile.interview_highlights), asText(profile.competitive_advantage)].filter(Boolean).join('\n');
  for (const m of longText.matchAll(PERSON_HINT)) {
    const name = (m[1] + m[2]).slice(0, 8);
    const kind = roleKindOf(name);
    if (kind && (ROLE_KINDS as readonly string[]).includes(kind) && kind !== '出镜人') push(people, { name, kind, status: '已确认' });
  }
  const audience = audienceName(profile);
  if (audience) push(people, { name: audience, kind: '顾客', status: '已确认' });

  for (const g of businessLines(profile as never)) push(goods, { name: g, kind: '主营', status: '已确认' });
  for (const g of segments(persona.mainProducts, 16)) push(goods, { name: g, kind: '主营', status: '已确认' });
  if (persona.signature) push(goods, { name: persona.signature.slice(0, 16), kind: '招牌', status: '已确认' });
  // 2026-11-22 抽样小样：核心卖点栏常填的是成交理由标签（有特色、实在不坑、口碑好），价格带也不是一样「货」，都不进货的清单
  for (const g of segments(profile.unique_selling_point, 14).filter(s => s.length >= 4 && !DEAL_REASON_WORDS.test(s)).slice(0, 3)) push(goods, { name: g, kind: '卖点', status: '已确认' });

  const placeText = [longText, persona.story, asText(profile.content_themes)].join('\n');
  for (const m of placeText.matchAll(PLACE_WORDS)) push(places, { name: PLACE_ALIAS[m[1]] ?? m[1], kind: '场景', status: '已确认' });

  for (const [key, kind] of [['fan_common_questions', '客人常问'], ['target_pain_points', '客人担心'], ['conversion_barriers', '成交顾虑'], ['target_needs', '客人想要']] as const) {
    for (const s of segments(profile[key], 30).slice(0, 4)) push(moments, { name: s, kind, status: '已确认' });
  }
  return { people, goods, places, moments };
}

/** 把账号近况并进盘点：上新、活动进货；人员进人；客人反馈、客流、想法进人群时刻。拍摄条件不进种子，单列 */
export function mergeUpdates(inv: PlanningInventory, updates: AccountUpdate[]): { inventory: PlanningInventory; notes: string[] } {
  const next: PlanningInventory = { people: [...inv.people], goods: [...inv.goods], places: [...inv.places], moments: [...inv.moments] };
  const notes: string[] = [];
  for (const u of updates) {
    const status: SeedStatus = u.status === '计划中' ? '计划中' : '近况';
    const name = u.content.slice(0, 30);
    // 近况放在最前面：抽样器对「近况」加权
    if (u.kind === '上新' || u.kind === '活动') next.goods.unshift({ name, kind: u.kind, status });
    else if (u.kind === '人员') next.people.unshift({ name, kind: roleKindOf(u.content) || '员工', status });
    else if (u.kind === '客人反馈' || u.kind === '客流' || u.kind === '想法') next.moments.unshift({ name, kind: u.kind, status });
    else notes.push(`${u.kind}（${u.status}）：${u.content}`);
  }
  const trim = (l: SeedItem[]) => l.slice(0, ITEM_MAX + 6);
  return { inventory: { people: trim(next.people), goods: trim(next.goods), places: trim(next.places), moments: trim(next.moments) }, notes };
}

/** 第二段：让模型把档案里的长句拆成条目（只回 JSON） */
export function inventoryPrompt(profileText: string): string {
  return [
    '下面是一个短视频账号的档案。请只根据档案原文，列出这个账号真实能拍到的人、在卖的货（商品、服务、工艺、价格带）、真实经营和服务发生的场景，以及目标客人在什么具体时刻、带着什么顾虑或需求。',
    '规则：',
    '- 每一项都要给出 source：档案里能证明它的原文摘录（逐字，8～30 字）。档案里只是提到、没有细节的人，status 写「待取材」；有原文依据的写「已确认」。',
    '- 不要补档案里没有的人、货、场；不要写通用的「顾客」「老板」，要写这个账号自己的说法（如「主厨老王」「下班顺路的上班族」）。',
    `- people 的 kind 只能是：${ROLE_KINDS.join('、')}。每类最多 ${ITEM_MAX} 项。`,
    '- 只返回 JSON，不要其他文字：{"people":[{"name":"","kind":"","status":"已确认","source":""}],"goods":[...],"places":[...],"moments":[...]}',
    '档案：',
    profileText.slice(0, 8000),
  ].join('\n');
}

const squash = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '');

/** 解析模型回的 JSON：已确认的必须能在档案原文里找到 source，找不到降为待取材；kind 不认识的人归类 */
export function parseInventoryReply(raw: string, sourceText: string): PlanningInventory | null {
  try {
    const data = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)) as Record<string, unknown>;
    const plain = squash(sourceText);
    const read = (v: unknown, person: boolean): SeedItem[] => (Array.isArray(v) ? v : []).flatMap((x) => {
      if (!x || typeof x !== 'object') return [];
      const o = x as Record<string, unknown>;
      const name = typeof o.name === 'string' ? o.name.trim().slice(0, 30) : '';
      if (name.length < 2) return [];
      const source = typeof o.source === 'string' ? squash(o.source) : '';
      const proven = source.length >= 4 && plain.includes(source);
      const kindRaw = typeof o.kind === 'string' ? o.kind.trim() : '';
      const kind = person ? ((ROLE_KINDS as readonly string[]).includes(kindRaw) ? kindRaw : roleKindOf(name)) : (kindRaw.slice(0, 8) || '档案');
      // 来源对不上的「已确认」降为待取材；连名字都在原文里找不到、来源也对不上的，丢掉
      if (!proven && !plain.includes(squash(name))) return o.status === '待取材' && person ? [{ name, kind, status: '待取材' as const }] : [];
      return [{ name, kind, status: proven && o.status !== '待取材' ? '已确认' as const : '待取材' as const }];
    }).slice(0, ITEM_MAX);
    const inv = { people: read(data.people, true), goods: read(data.goods, false), places: read(data.places, false), moments: read(data.moments, false) };
    return inv.people.length + inv.goods.length ? inv : null;
  } catch {
    return null;
  }
}

/** 两份盘点合并（程序拆的在前，模型补的去重后接上） */
export function mergeInventories(a: PlanningInventory, b: PlanningInventory | null): PlanningInventory {
  if (!b) return a;
  const out: PlanningInventory = { people: [...a.people], goods: [...a.goods], places: [...a.places], moments: [...a.moments] };
  for (const key of ['people', 'goods', 'places', 'moments'] as const) for (const item of b[key]) push(out[key], item);
  return out;
}

export function readInventory(v: unknown): PlanningInventory | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const list = (x: unknown): SeedItem[] => (Array.isArray(x) ? x : []).flatMap((i) => {
    const r = i as Record<string, unknown>;
    return r && typeof r.name === 'string' && typeof r.kind === 'string' && ['已确认', '待取材', '近况', '计划中', '编导确认'].includes(String(r.status))
      ? [{ name: r.name, kind: r.kind, status: r.status as SeedStatus }] : [];
  });
  return { people: list(o.people), goods: list(o.goods), places: list(o.places), moments: list(o.moments) };
}
