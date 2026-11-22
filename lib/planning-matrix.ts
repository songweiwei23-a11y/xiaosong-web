/**
 * 创作方向、内容规划的组合抽样器（2026-11-22 同质化整改，「先盘点、再组合、后创作」第二步）。
 *
 * 原来靠提示词里的清单让模型自己「拉开差异」，模型最省事的做法是沿用同一套清单换说法，越管越像。
 * 现在由程序从这个账号自己的素材盘点（lib/planning-inventory，含账号近况）里，给每张方向卡抽一组出发点：
 * 主角 × 货 × 场 × 人群时刻 × 主爆款元素。模型在这组素材里自由想拍什么、怎么拍；脚本结构不进种子，仍由模型最后按母题选。
 *
 * 纯函数、不调模型；随机数用 requestId 做种子，同一次请求可复现，不同次天然不同。
 */
import { roleKindOf } from './planning-roles';

/** 编导确认：编导在素材库里加的、改过的条目（2026-11-22），抽样时和「已确认」一样用 */
export type SeedStatus = '已确认' | '待取材' | '近况' | '计划中' | '编导确认';

export interface SeedItem {
  name: string;
  /** 人：角色类别（lib/planning-roles）；货、场、人群时刻：来源类别 */
  kind: string;
  status: SeedStatus;
}

export interface PlanningInventory {
  people: SeedItem[];
  goods: SeedItem[];
  places: SeedItem[];
  moments: SeedItem[];
}

export interface PlanningSeed {
  slot: number;
  role?: string;
  person: SeedItem;
  goods: SeedItem;
  place?: SeedItem;
  moment?: SeedItem;
  element: string;
}

export interface SeedHistory {
  /** 近期已出方向的主角类别、主元素、整行文字（lib/planning-history） */
  role: string;
  element: string;
  line: string;
}

export interface SampleOptions {
  inventory: PlanningInventory;
  /** 要抽几组 */
  n: number;
  /** 每组的视频目的（内容规划按排期表；方向不传） */
  roles?: (string | undefined)[];
  /** 本行业可用的八大元素名 */
  elements: string[];
  history?: SeedHistory[];
  /** 策略卡的「多做 / 少做 / 试过没成」原文：名字出现在里面的素材加权或降权 */
  weights?: { more?: string[]; less?: string[]; dropped?: string[] };
  /** 随机种子（requestId） */
  seed: string;
  /** 额外多抽几组备用（补写时给要换的卡） */
  spare?: number;
}

/** 一条素材缺口：缺哪一类、缺什么、补上能多出什么（素材库面板直接显示） */
export interface SeedGap {
  group: 'people' | 'goods' | 'places' | 'moments' | 'total';
  need: string;
  gain: string;
}

export interface SampleResult {
  seeds: PlanningSeed[];
  spare: PlanningSeed[];
  /** 素材不够时的说明（给模型转告用户：还缺什么素材），由 gaps 拼成 */
  shortage: string;
  gaps: SeedGap[];
}

/** 覆盖上限：同一类主角、同一个主元素、同一件货、同一个场、同一个人群时刻在一批里最多占几成 */
export const SEED_CAPS = { person: 0.4, element: 0.4, goods: 0.3, place: 0.5, moment: 0.25, pending: 1 / 3 };

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** mulberry32：可复现的伪随机数 */
export function seededRandom(seed: string): () => number {
  let a = hashSeed(seed) || 1;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: T[], score: (x: T) => number, rand: () => number): T | undefined {
  const scored = items.map(x => ({ x, w: Math.max(0, score(x)) })).filter(s => s.w > 0);
  const total = scored.reduce((sum, s) => sum + s.w, 0);
  if (!scored.length || total <= 0) return items[0];
  let r = rand() * total;
  for (const s of scored) { r -= s.w; if (r <= 0) return s.x; }
  return scored[scored.length - 1].x;
}

const mentions = (texts: string[] | undefined, name: string) => {
  const key = name.replace(/[^\p{L}\p{N}]/gu, '');
  return key.length >= 2 && (texts ?? []).some(t => t.replace(/[^\p{L}\p{N}]/gu, '').includes(key));
};

/** 目的和主角的亲和：人设型多用出镜人、员工、家人；变现型多用顾客 */
function roleAffinity(role: string | undefined, kind: string): number {
  if (role === '人设型') return ['出镜人', '员工', '家人'].includes(kind) ? 1.6 : 0.8;
  if (role === '变现型') return ['熟客', '新客', '顾客'].includes(kind) ? 1.4 : 1;
  return 1;
}

/** 抽一批组合种子 */
export function samplePlanningSeeds(o: SampleOptions): SampleResult {
  const rand = seededRandom(o.seed);
  const { people, goods, places, moments } = o.inventory;
  const elements = o.elements.length ? o.elements : ['成本', '反差', '人群'];
  const history = o.history ?? [];
  const gaps: SeedGap[] = [];
  const personKinds = new Set(people.map(p => p.kind));
  if (!people.length) gaps.push({ group: 'people', need: '档案里没有可以出镜或可以拍到的具体的人（出镜人、员工、顾客都没写）', gain: '补上出镜人和常接触的员工、熟客，才能按不同的人分出方向' });
  else if (personKinds.size < 3) gaps.push({ group: 'people', need: `档案里能拍到的人只有${[...personKinds].join('、')}这${personKinds.size}类`, gain: '补充员工、熟客、供货方等真实接触的人，能多出不同主角的方向' });
  if (!goods.length) gaps.push({ group: 'goods', need: '档案里没写具体在卖的商品或服务', gain: '补上主营、招牌和价格带，方向才有具体的货可讲' });
  else if (goods.length < 3) gaps.push({ group: 'goods', need: '档案里具体在卖的商品或服务只有' + goods.map(g => g.name).join('、'), gain: '补充其他品类、价格带或服务环节，能多出不同的切点' });
  if (!places.length) gaps.push({ group: 'places', need: '档案里没写在哪儿经营、在哪儿服务', gain: '补上门店、后厨、上门现场这类真实场景，能多出换个场景拍的方向' });
  if (!moments.length) gaps.push({ group: 'moments', need: '档案里没写目标客人的具体顾虑、需求或常问的问题', gain: '补上客人常问、担心、想要的事，能多出从客人那一刻切进去的方向' });
  // 素材能撑起的组数：人类别 × 货 × 场（至少 1）× 人群时刻（至少 1），再按覆盖上限折算；最少给 3 组
  const roomy = Math.max(3, Math.min(o.n, Math.max(1, personKinds.size) * Math.max(1, goods.length) * Math.max(1, Math.min(places.length, 3)) * Math.max(1, Math.min(moments.length, 3))));
  const n = Math.min(o.n, people.length && goods.length ? roomy : 3);
  if (n < o.n && people.length && goods.length) gaps.push({ group: 'total', need: `按现有素材，这一批能拍出明显不同的方向大约 ${n} 个`, gain: '' });

  const used = { kind: new Map<string, number>(), element: new Map<string, number>(), goods: new Map<string, number>(), place: new Map<string, number>(), moment: new Map<string, number>(), pending: 0, combo: new Set<string>() };
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  const capOf = (share: number, total: number, options: number) => Math.max(1, Math.ceil(total * share), Math.ceil(total / Math.max(1, options)));
  const histKind = (k: string) => history.filter(h => h.role === k).length;
  const histElement = (e: string) => history.filter(h => h.element === e).length;
  const histName = (name: string) => history.filter(h => mentions([h.line], name)).length;
  const weight = (name: string) => (mentions(o.weights?.more, name) ? 1.5 : 1) * (mentions(o.weights?.less, name) ? 0.5 : 1) * (mentions(o.weights?.dropped, name) ? 0.2 : 1);
  const pendingCap = Math.max(1, Math.floor(o.n * SEED_CAPS.pending));
  const isPending = (x?: SeedItem) => x?.status === '待取材' || x?.status === '计划中';

  const draw = (slot: number, role: string | undefined, total: number): PlanningSeed | null => {
    if (!people.length || !goods.length) return null;
    const person = pick(people, p => {
      const count = used.kind.get(p.kind) ?? 0;
      const cap = capOf(SEED_CAPS.person, total, personKinds.size);
      return (count >= cap ? 0.03 : 1 / (1 + count)) / (1 + 0.4 * histKind(p.kind)) * roleAffinity(role, p.kind) * weight(p.name)
        * (isPending(p) && used.pending >= pendingCap ? 0.1 : 1) * (p.status === '近况' ? 1.4 : 1);
    }, rand)!;
    const g = pick(goods, x => {
      const count = used.goods.get(x.name) ?? 0;
      const cap = capOf(SEED_CAPS.goods, total, goods.length);
      const combo = used.combo.has(person.kind + '|' + x.name) ? 0.15 : 1;
      return (count >= cap ? 0.03 : 1 / (1 + count)) * combo / (1 + 0.4 * histName(x.name)) * weight(x.name)
        * (isPending(x) && used.pending >= pendingCap ? 0.1 : 1) * (x.status === '近况' ? 1.5 : 1);
    }, rand)!;
    const place = places.length ? pick(places, x => {
      const count = used.place.get(x.name) ?? 0;
      return (count >= capOf(SEED_CAPS.place, total, places.length) ? 0.05 : 1 / (1 + count)) * weight(x.name);
    }, rand) : undefined;
    const moment = moments.length ? pick(moments, x => {
      const count = used.moment.get(x.name) ?? 0;
      return (count >= capOf(SEED_CAPS.moment, total, moments.length) ? 0.05 : 1 / (1 + count)) / (1 + 0.3 * histName(x.name)) * weight(x.name) * (x.status === '近况' ? 1.4 : 1);
    }, rand) : undefined;
    const element = pick(elements, e => {
      const count = used.element.get(e) ?? 0;
      return (count >= capOf(SEED_CAPS.element, total, elements.length) ? 0.03 : 1 / (1 + count)) / (1 + 0.25 * histElement(e)) * weight(e);
    }, rand)!;
    bump(used.kind, person.kind); bump(used.goods, g.name); bump(used.element, element);
    if (place) bump(used.place, place.name);
    if (moment) bump(used.moment, moment.name);
    if ([person, g, moment].some(isPending)) used.pending += 1;
    used.combo.add(person.kind + '|' + g.name);
    return { slot, role, person, goods: g, place, moment, element };
  };

  const seeds: PlanningSeed[] = [];
  for (let i = 0; i < n; i++) {
    const s = draw(i + 1, o.roles?.[i], n);
    if (s) seeds.push(s);
  }
  const spare: PlanningSeed[] = [];
  for (let i = 0; i < (o.spare ?? 0); i++) {
    const s = draw(0, undefined, n + (o.spare ?? 0));
    if (s) spare.push(s);
  }
  return { seeds, spare, shortage: gaps.map(g => g.need + (g.gain ? '；' + g.gain : '')).join('；'), gaps };
}

const label = (x: SeedItem) => x.name + (x.status === '已确认' || x.status === '编导确认' ? '' : `（${x.status}）`);

/** 一组种子写成一行（不带「种子」字样，给模型、也给补写提示词用） */
export function seedLine(s: PlanningSeed): string {
  return [
    `讲谁的事＝${label(s.person)}${s.person.kind && !s.person.name.includes(s.person.kind) && !/[\p{L}]{6,}/u.test(s.person.kind) ? `（${s.person.kind}）` : ''}`,
    `货＝${label(s.goods)}`,
    s.place ? `场＝${label(s.place)}` : '',
    s.moment ? `人群时刻＝${label(s.moment)}` : '',
    `主元素＝${s.element}`,
  ].filter(Boolean).join('；');
}

export interface SeedBlockOptions {
  task: '创作方向' | '内容规划';
  /** 用户要的方向个数（方向）；内容规划不用 */
  requested?: number;
  /** 方向：自由位个数 */
  free?: number;
  /** 拓展模式：种子只在被拓展方向的范围内使用 */
  expand?: boolean;
  /** 账号近况里的拍摄条件、其他提醒（不进种子，单列） */
  notes?: string[];
}

/** 把种子写成提示词里的一段（替换 lib/planning-seed-slot 的占位） */
export function renderSeedBlock(result: SampleResult, o: SeedBlockOptions): string {
  const { seeds, shortage } = result;
  const free = o.task === '创作方向' ? (o.free ?? 2) : 0;
  const lines: string[] = ['## 本批的出发点（按这个账号的素材和近况分配，每次生成都不同）'];
  if (o.task === '创作方向') {
    lines.push(`下面 ${seeds.length} 组素材依次分给方向1到方向${seeds.length}，一组对应一个方向：这个方向的人货场切点、目标人群与时刻、主爆款元素从这组出发写；写作对象、证据、视频目的、脚本结构由你按这组素材定。`);
    for (const s of seeds) lines.push(`- 方向${s.slot}：${seedLine(s)}`);
    if (free) lines.push(`- 方向${seeds.length + 1}${free > 1 ? `到方向${seeds.length + free}` : ''}：自由发挥，不受上面素材分配的限制，写你认为这个账号最值得拍、又和上面都明显不同的方向。`);
    const total = seeds.length + free;
    if (o.requested && total < o.requested) lines.push(`这一批出 ${total} 个方向（用户选了 ${o.requested} 个；按现有素材能拍出明显不同的就这么多，不要换说法凑数），在开头思路段用一句话说明为什么是这个数。`);
    else if (o.requested) lines.push(`一共出 ${o.requested} 个方向：前 ${Math.min(seeds.length, o.requested - free)} 个按上面的分配，其余自由发挥。`);
  } else {
    lines.push('排期表每一行配一组素材，这一行的方向卡从这组出发写：人货场切点、目标人群与时刻、主爆款元素从这组来；写作对象、证据、脚本结构由你按素材定。排期表之后的备选方向不受分配限制，自由发挥。');
    for (const s of seeds) lines.push(`- 方向${s.slot}${s.role ? `（${s.role}）` : ''}：${seedLine(s)}`);
  }
  lines.push(
    '用法：',
    '- 这些只定出发点：拍什么事、什么角度、看点在哪、怎么拍最抓人，由你自由发挥。',
    '- 哪一组在这个账号拍不出来、或者和视频目的明显不搭，可以换成档案或账号近况里相近的素材，在「为什么」里一句话说明换了什么；不要硬写。',
    '- 「讲谁的事」是这条围绕的人，由出镜人自己来讲，不去采访、不请他们出镜（员工、家人这类本来就会出镜的除外）；标「待取材」的，证据一栏写成出镜人待实测、待整理的内容，不编经历、原话和结果。标「近况」的是这段时间刚发生的事，可以当事实用；标「计划中」的只能写成计划或待拍，不写成已经发生。',
    '- 结果里不要出现「出发点」「分配」「素材组」这类说法，也不要提这份清单。',
  );
  if (o.expand) lines.push('- 这次是在用户带来的方向上拓展：只在那个方向的主题和目的范围内使用这些素材；和那个主题无关的素材不用，换成范围内的。');
  if (o.notes?.length) lines.push('这段时间的其他情况（安排方向时考虑）：', ...o.notes.map(n => '- ' + n));
  if (shortage) lines.push(`素材缺口：${shortage}。在开头思路段用一句话告诉用户还缺哪类素材、补上后能多出什么样的方向。`);
  return lines.join('\n');
}

/** 补写时备用的几组（一行一组） */
export function spareSeedLines(result: SampleResult): string[] {
  return result.spare.map(seedLine);
}

/** 种子在 usage_metadata 里的记录（不进正文）：每组只记主角类别、货、主元素 */
export function seedSignature(s: PlanningSeed): string {
  return [roleKindOf(s.person.kind) || s.person.kind, s.goods.name, s.place?.name ?? '', s.element].join('|');
}
