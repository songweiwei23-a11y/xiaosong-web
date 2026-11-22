/**
 * 脚本打法的唯一出处（2026-10-30）。
 *
 * 四大脚本（薛老师，管「话怎么讲」）和 36 计（小黄，管「事件怎么拍」）是两个派别。
 * 规则：一条脚本只用一派，选题标了哪一派，跳到脚本就用哪一派，不叠加。
 *   - 选题标了 36 计 → 脚本用那一计，脚本结构不带四大脚本
 *   - 选题标了四大脚本的某一种 → 脚本用那一种，不带 36 计
 *   - 什么都没标 → 脚本页让 AI 在两派里挑一派，只挑一派
 *
 * 脚本页、选题跳转、内容规划、创作方向都从这里取选项和判定，别在别处再写一份。
 */
import { FOUR_SCRIPT_CHOICES, fourScriptOfStructure, isPlanningFourOnlyPolicy, scriptFormOfTopic, type CreationSettings } from './creation-settings';
import { GROWTH_TACTICS } from './growth-tactics';
import { roleOfTactic } from './content-roles';
import { AUTO_TACTIC, tacticInText } from './creative-routes';
import { splitTopicSections } from './topic-library';
import { DEFAULT_SCRIPT_SHARE, normalizeScriptShare, routeCounts, tacticMixRule } from './tactic-mix';
import { VIRAL_ELEMENTS } from './viral-elements';
import { roleKindOf, textSimilarity } from './planning-roles';
import { HOST_FIRST_EVIDENCE, plansInterview } from './host-first';

export type RouteSchool = 'four' | 'tactic';

export interface RouteOption {
  /** 'four:<结构 id>' 或 'tactic:<计名>'，全站只用这一种写法 */
  key: string;
  school: RouteSchool;
  /** 卡片标题：「晒过程·火车节」或「第32计 换个视角」 */
  title: string;
  /** 这一派的说法：四大脚本讲怎么讲，36 计讲怎么拍 */
  kind: string;
  /** 适合的目的：流量 / 人设 / 变现 */
  fit: string;
}

/** 四大脚本各对一个目的（薛老师的说法，和 lib/content-roles 的注释一致） */
const FOUR_FIT: Record<string, string> = { 教知识: '流量（涨粉）', 聊观点: '人设（吸真粉丝）', 晒过程: '变现（促成交）', 讲故事: '人设（高客单成交）' };

export const SCHOOL_LABEL: Record<RouteSchool, string> = {
  four: '四大脚本 · 薛老师 · 讲怎么讲',
  tactic: '36 计 · 小黄 · 怎么拍',
};

/** 两派的全部选项：先四大脚本（7 种），后 36 计（按序号） */
export function routeOptions(): RouteOption[] {
  const four: RouteOption[] = FOUR_SCRIPT_CHOICES.map((c) => ({
    key: `four:${c.structure}`,
    school: 'four',
    title: c.name,
    kind: '四大脚本 · 讲怎么讲',
    fit: FOUR_FIT[c.head] ?? '不限',
  }));
  const tactic: RouteOption[] = [...GROWTH_TACTICS].sort((a, b) => a.no - b.no).map((t) => ({
    key: `tactic:${t.name}`,
    school: 'tactic',
    title: `第${t.no}计 ${t.name}`,
    kind: '36 计 · 怎么拍',
    fit: roleOfTactic(t.name) ?? '不限',
  }));
  return [...four, ...tactic];
}

/** 选项 key 是 36 计时返回计名，否则 undefined（选题页要的是「打法」这个字段） */
export function tacticOfRoute(key: string): string | undefined {
  return key.startsWith('tactic:') ? key.slice('tactic:'.length) : undefined;
}

/** Only read the selected cards' declared structure, never a tactic mentioned as evidence. */
export function directionRouteCards(reference: string) {
  const text = reference.split('【最初的想法')[0].replace(/\*\*/g, '');
  const options = routeOptions();
  const cards: { name: string; route: RouteOption; label: string }[] = [];
  let name = '';
  for (const line of text.split('\n')) {
    const heading = line.match(/^\s*(?:#{2,4}\s*)?方向\s*[\d一二三四五六七八九十]*\s*[：:、.]\s*(.+)$/u);
    if (heading) name = heading[1].trim();
    const field = line.match(/^\s*[-*]?\s*(?:内容类型|指定脚本结构)(?:（[^）]*）)?\s*[：:]\s*(.+)$/u)?.[1];
    if (!field) continue;
    const value = field.normalize('NFKC').replace(/\s/g, '');
    const route = options.find(o => value.includes(o.title.replace(/\s/g, '')) || (o.school === 'tactic' && value.includes(o.key.slice(7))));
    if (route) cards.push({ name, route, label: (route.school === 'four' ? '四大脚本·' : '36计·') + route.title });
  }
  return cards;
}

/** 四大脚本专用链的选题、脚本、分镜：方向卡没写出可识别结构时也不能退回 36 计。 */
export const FOUR_ONLY_TOPIC_RULE = '这批内容来自只用四大脚本的创作链：每条只用一个四大脚本结构，写成「四大脚本·结构名」（' + FOUR_SCRIPT_CHOICES.map(c => c.name).join('、') + '）。不得写36计、三十六计或任何计名。内容默认由出镜人自己讲、自己演示和实测，不安排采访、街访。';

export function directionStructureRule(reference: string): string {
  const cards = directionRouteCards(reference);
  if (!cards.length) return '';
  return [
    '每条选题只承接一个所选方向。「承接」先写该方向原名，「打法」一栏逐字写该方向的完整结构名；不得追加另一派结构。',
    '表达框架与脚本推进沿用同一个结构。现场观察、实测只是取证手段，不能变成「36计·街头采访」或任何另一派打法；方向里写着采访的，改成出镜人自己讲或实测。',
    '各题的差异只能来自观众问题、案例、证据、动作和爆款看点。',
    ...cards.map(c => c.name + ' → ' + c.label),
  ].join('\n');
}

export function topicStructureIssue(markdown: string, reference: string): string {
  const cards = directionRouteCards(reference);
  if (!cards.length) return '';
  const topics = splitTopicSections(markdown);
  if (!topics.length) return '缺少可识别的逐条选题';
  for (const topic of topics) {
    const body = topic.body.replace(/<!--[^]*?-->/g, '').replace(/\*\*/g, '');
    const readField = (names: string) => body.match(new RegExp('^[\\t #>*🅰️0-9⃣-]*(?:' + names + ')[\\t ]*(?:[：:][\\t ]*)?(?:\\r?\\n[\\t -]*)?([^\\n]+)', 'mu'))?.[1]?.trim() ?? '';
    const anchor = readField('承接');
    const card = cards.length === 1 ? cards[0] : cards.find(c => c.name && anchor.includes(c.name));
    if (!card) return topic.title + '缺少所选方向的名称';
    const label = readField('打法|指定脚本结构|内容类型');
    const structure = readField('脚本结构');
    const frame = readField('表达框架');
    const route = card.route;
    const specified = route.school === 'four' ? route.title : route.key.slice(7);
    if (!label.includes(specified)) return topic.title + '应使用' + card.label;
    const declared = [label, frame, structure].join('\n');
    const mixed = route.school === 'four' ? /(?:36\s*计|第\s*\d+\s*计)/u.test(declared) || /^(?:人物采访|街头采访|街采)(?:$|[｜|：:·（(，,])/mu.test([frame, structure].join('\n'))
      : /四大脚本/u.test(declared);
    if (mixed || routeOptions().some(o => o.school === 'four' && o.key !== route.key && declared.includes(o.title))) return topic.title + '同时出现其他脚本结构';
  }
  return '';
}

/** 一个选项归哪一派 */
export function schoolOf(key: string): RouteSchool | undefined {
  if (key.startsWith('four:')) return 'four';
  if (key.startsWith('tactic:')) return 'tactic';
  return undefined;
}

/**
 * 页面上的两个字段（打法 tactic、脚本结构 structure）→ 选项 key。
 * 36 计优先：两个都有时以 36 计为准（这种情况只来自旧数据，不能叠用）。什么都没有返回空串（AI 挑）。
 */
export function routeKeyOf(tactic: string | null | undefined, structure: string | null | undefined): string {
  if (tactic && tactic !== AUTO_TACTIC) return `tactic:${tactic}`;
  const four = fourScriptOfStructure(structure ?? undefined);
  return four ? `four:${four.structure}` : '';
}

/** 选项 key → 写进脚本页两个字段的值。一派只写它自己那一个字段，另一个归零 */
export function routeFields(key: string): { tactic: string; structure: string } {
  if (key.startsWith('tactic:')) return { tactic: key.slice('tactic:'.length), structure: 'auto' };
  if (key.startsWith('four:')) return { tactic: AUTO_TACTIC, structure: key.slice('four:'.length) };
  return { tactic: AUTO_TACTIC, structure: 'auto' };
}

/**
 * 一段选题正文标的是哪一派。两派同时出现时返回空：混派是无效契约，
 * 不能再用“36 计优先”悄悄掩盖，从而把错误路线带给脚本页。
 */
export function topicRouteOf(body: string): string {
  const tactic = tacticInText(body);
  // 四大脚本：写全名「晒过程·火车节」；只写类型时结构留空，不替编导选。
  const four = scriptFormOfTopic(body);
  if (tactic && four.structure) return '';
  if (tactic) return `tactic:${tactic}`;
  return four.structure ? `four:${four.structure}` : '';
}

/** 一批选题里，每一条各自标的派别：标题 → 选项 key（没标的不出现在结果里） */
export function topicRoutesOf(markdown: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of splitTopicSections(markdown)) {
    const key = topicRouteOf(s.body);
    if (key) out[s.title] = key;
  }
  return out;
}

export function fourOnlyPlanningRouteRule(): string {
  return `本链路只允许四大脚本。每张卡必须写且只写一个精确结构，写成「四大脚本·」加下列完整名称之一（含大类，例如「四大脚本·晒过程·过程展示」，不能只写「四大脚本·过程展示」）：${FOUR_SCRIPT_CHOICES.map((choice) => choice.name).join('、')}。不得写36计、三十六计、计名、裸脚本大类或第二套结构；观察、实测只可作为取证动作，默认由出镜人自己讲，不安排采访、街访。`;
}

/**
 * 「四大脚本·揭秘型」这类漏了大类的写法补成完整名称（2026-11-21 真实模型验收里出现）。
 * 每个结构名只属于一个大类，补全不改变意思；已写全的不动。
 */
export function canonicalFourScriptLabels(text: string): string {
  return FOUR_SCRIPT_CHOICES.reduce((out, c) => out.replace(new RegExp('四大脚本\\s*[·・.．]\\s*' + c.shape + '(?![\\p{L}])', 'gu'), '四大脚本·' + c.name), text);
}

/**
 * 内容规划、创作方向的发散合同（2026-11-21 产品方）：方向围绕人货场设计，不靠打法凑差异。
 * 先定母题（人货场切点、人群时刻、写作对象、证据），再配目的、爆款元素，最后才选四大脚本结构。
 */
/*
 * 2026-11-22 同质化整改：原来这里写死了一份主角清单（老板或主厨、员工、熟客、第一次来的顾客、供货方、隔壁商户……）
 * 和货场清单（采购和备料、打烊后、街坊……）。每个账号、每一批都从同一份清单里挑，补写时又再喂一遍，结果跨账号趋同。
 * 现在人、货、场只从这个账号自己的档案、近况和【本批组合种子】里取，提示词里不再给通用名单。
 */
export const PLANNING_DIVERGENCE_RULE = [
  '设计顺序：先盘点这个账号自己能亲自拍到的人、货（在卖的商品和服务、价格带、工艺）、场（真实发生经营和服务的地方）——只用档案、账号近况和【本批组合种子】里有的；把它们组合成不同的人货场切点，再确定目标人群在什么具体时刻会关心、这条讲给谁听、靠什么真实证据拍出来；然后配视频目的和主爆款元素；最后才为这个母题选一个最合适的四大脚本结构。',
  '结构跟着母题选，不拿结构凑差异：同一结构可以出现在多个方向，但这些方向的人货场切点、人群时刻、写作对象和证据必须实质不同。',
  '任意两个方向至少在两项上实质不同：人货场切点、目标人群与时刻、写作对象、证据来源、视频目的、主爆款元素。',
  '人要轮换：人货场切点开头写这张卡的主角（只写一个人或一类人）。一批里主角至少用到 3 类不同角色，同一类角色（同一个人换个叫法也算同一类）最多占一半的方向；这个账号素材里的人不到 3 类时，如实少用，并在思路段说明还缺哪类人的素材，不编人凑数。主角是「这条讲谁的事」，不是要去采访谁：除出镜人和账号里真会出镜的人（员工、家人）以外，其他人都由出镜人讲自己真实接触过的经历，不去采访、不请他们出镜，也不编他们的经历和原话。',
  '货和场也要轮换：不要所有方向都围着同一个招牌品、同一个地方；这个账号在卖的其他品类、价格带、服务环节和真实经营场景都可以成为切点。',
  '爆款元素只从八大爆款元素里选：' + VIRAL_ELEMENTS.map(e => e.name).join('、') + '。同一个主元素最多占这批方向的四成。成交理由清单里的卖点词、36计的计名、热点和认知类说法都不是爆款元素：卖点写进成交理由，其余写进“观众为什么会停下来看”。',
  '以下都算伪差异、不算新方向：只换标题同义词；同一个问题换个地点或道具；同一组镜头贴不同爆款元素标签；只换结构名而证据和叙事推进不变；同一人货场关系分成“避坑版、故事版、老板版、体验版”。',
  '资料不够时宁可写“待实测/待整理：出镜人要拍什么、怎么做”，或少出可拍方向；不安排采访、街访，不得编造人物、顾客反馈、价格、效果、经营数据或案例。',
].join('\n');

/**
 * 方向卡的爆款元素一栏（2026-11-21）：Dify「开物」应用的系统提示词里另有 17 个成交理由和 36 计清单，
 * 模型会把「专业强」「便利性」「地域差异」这类词填进元素栏；这里写死起头格式，和 hasPlanHook 的读法一致。
 */
// 2026-11-22：原来带一个具体示例「成本｜镜头里数出一份串串用了多少料」，元素和题材都被它往同一处拉，改成只写格式
export const PLANNING_ELEMENT_FIELD = '- **爆款元素**：开头直接写一个元素名，只能是八大爆款元素之一（' + VIRAL_ELEMENTS.map(e => e.name).join('、') + '），再用「｜」接观众为什么会停下来看、镜头怎么兑现，写成「元素名｜看点和镜头」；不要写成「主元素是……」，不要用成交理由或计名当元素';

/** 四大脚本专用链每张方向卡必须填的母题字段；字段名与 lib/direction-seed 读取的一致。 */
export const PLANNING_MOTHER_FIELDS = [
  '- **人货场切点**：这条讲谁的事（主角，一个人或一类人；由出镜人来讲，不去采访）× 什么商品或服务（货）× 在哪个场景（场），写成「人 × 货 × 场」',
  '- **目标人群与时刻**：哪类人、在什么具体时刻或处境下会想看这条',
  '- **写作对象**：这条讲给谁听、替谁说话（从这个账号的目标人群里挑一类具体的人）',
  '- **证据/待取材**：' + HOST_FIRST_EVIDENCE,
].join('\n');

const MOTHER_FIELD_LABELS = ['人货场切点', '目标人群与时刻', '写作对象', '证据/待取材'] as const;
// 「第三计划」「36计算」这类普通词不算计名
const TACTIC_WORDS = /(?:36\s*计|三十六计|第\s*[\d一二三四五六七八九十]+\s*计)(?![划算较时量费数件])/u;

function planCards(text: string) {
  return text.normalize('NFKC').replace(/\*\*/g, '').split(/(?=^#{2,4}\s*方向\s*\d+)/m)
    .filter(card => /^#{2,4}\s*方向\s*\d+/.test(card))
    .map(card => card.split(/\n#{1,4}\s/)[0]);
}

function cardField(card: string, label: string): string {
  const escaped = label.replace(/[/]/g, '\\/');
  return card.match(new RegExp('^[\\t >-]*' + escaped + '\\s*[:：]\\s*(.+)$', 'mu'))?.[1]?.trim() ?? '';
}

const signature = (value: string) => value.replace(/[^\p{L}\p{N}]/gu, '');

/** 人货场切点里的主角：第一个「×」前那段，去掉括号里的补充说明 */
export function planningSubject(card: string): string {
  const pgp = cardField(card, '人货场切点');
  const head = pgp.split(/\s*[×xX＊*]\s*/u)[0].replace(/[（(][^）)]*[）)]/gu, '').replace(/[（(]?人[）)]?$/u, '');
  return signature(head);
}

/** 一张方向卡的母题摘要：用来和同批、和历史比「是不是换了几个字的同一件事」 */
export function planningMotherText(card: string): string {
  return ['人货场切点', '目标人群与时刻', '写作对象'].map(label => cardField(card, label)).join('｜');
}

/** 一张方向卡的主爆款元素（只认八大元素） */
export function planningElement(card: string): string {
  const hook = cardField(card, '爆款元素').replace(/^\s*(?:主(?:爆款)?元素|核心元素)\s*(?:是|为|用)?\s*[：:|｜]?\s*/, '');
  return VIRAL_ELEMENTS.find(e => hook.startsWith(e.name))?.name ?? '';
}

/**
 * 主角集中度（不阻断交付，只用于定点补写）：4 张以上的批次，同一类角色最多占一半；6 张以上至少 3 类角色。
 * 2026-11-22：先归到角色类别再比（lib/planning-roles），「南乐濮阳实体店老板」「一个本地老板」「你自己」算同一类。
 * 超出的卡按出现顺序从后往前挑出来，交给补写换主角。
 */
function subjectSpreadIssues(cards: string[]): PlanningCardIssue[] {
  const subjects = cards.map(card => cardField(card, '人货场切点').split(/\s*[×xX＊*]\s*/u)[0]);
  const kinds = subjects.map(s => roleKindOf(s));
  const valid = kinds.filter(Boolean);
  if (valid.length < 4) return [];
  const groups = new Map<string, number[]>();
  kinds.forEach((s, i) => { if (s) groups.set(s, [...(groups.get(s) ?? []), i]); });
  const limit = Math.floor(valid.length / 2);
  const out: PlanningCardIssue[] = [];
  for (const [kind, indexes] of groups) {
    const shown = signature(subjects[indexes[indexes.length - 1]].replace(/[（(][^）)]*[）)]/gu, '')) || kind;
    if (indexes.length > limit) for (const index of indexes.slice(limit)) out.push({ index, reason: `主角又是「${shown}」这一类（${kind}），本批已有${indexes.length}张都是这一类，换一类不同的人做主角`, soft: true });
  }
  if (!out.length && valid.length >= 6 && groups.size < 3) {
    const largest = [...groups.values()].sort((a, b) => b.length - a.length)[0];
    out.push({ index: largest[largest.length - 1], reason: '本批主角少于3类，换一类前面没出现过的人做主角', soft: true });
  }
  return out;
}

/** 主元素集中度（软）：5 张以上，同一个主元素最多占四成，多出来的从后往前挑 */
function elementSpreadIssues(cards: string[]): PlanningCardIssue[] {
  const elements = cards.map(planningElement);
  const valid = elements.filter(Boolean);
  if (valid.length < 5) return [];
  const limit = Math.max(1, Math.ceil(valid.length * 0.4));
  const groups = new Map<string, number[]>();
  elements.forEach((e, i) => { if (e) groups.set(e, [...(groups.get(e) ?? []), i]); });
  return [...groups].flatMap(([element, indexes]) => indexes.length > limit
    ? indexes.slice(limit).map(index => ({ index, reason: `主爆款元素又是「${element}」，本批已有${indexes.length}张，换一个适合这张卡素材的其他元素`, soft: true }))
    : []);
}

export interface PlanningCardIssue { index: number; reason: string; /** 主角、元素集中或和以前相似：只补写，不阻断交付 */ soft?: boolean }

export interface PlanningIssueOptions {
  /** 本档案近期已出的方向（方向名｜母题摘要），和它们几乎一样的卡标成软问题 */
  history?: string[];
  /** 出镜人自己讲（用户没要采访）：证据、内容方向里安排了采访、街访的卡标成软问题，补写成出镜人自己讲 */
  hostFirst?: boolean;
}

/** 两张卡母题摘要的相似度到这个值就算「换了几个字的同一件事」 */
export const PLANNING_SIMILAR = 0.6;

/** 方向卡标题（「### 方向3：」后面那段） */
export function cardTitle(card: string): string {
  return card.split('\n')[0].replace(/^#{2,4}\s*方向\s*\d+\s*[：:、.]?\s*/, '').trim();
}

/** 历史比对用的一行：方向名｜母题摘要（lib/planning-history 存的也是这一行） */
export function planningHistoryLine(card: string): string {
  return cardTitle(card) + '｜' + planningMotherText(card);
}

/** 一段成稿里每张方向卡（去掉加粗、只留卡片本身） */
export function planningCardsOf(text: string): string[] {
  return planCards(text);
}

/**
 * 四大脚本专用链的方向卡验收：母题字段齐全、全文不出现 36 计、批内没有同一母题的伪差异。
 * 2026-11-22：伪差异按意思比（母题摘要相似度），不再只认完全相同；另加元素集中、和近期历史重复两项软问题。
 * 返回有问题的卡序号（从 0 起）和原因；全部合格返回空数组。
 */
export function planningCardIssues(text: string, options: PlanningIssueOptions = {}): PlanningCardIssue[] {
  const cards = planCards(text);
  const issues: PlanningCardIssue[] = [];
  const seen: { index: number; key: string; mother: string }[] = [];
  for (const [index, card] of cards.entries()) {
    if (TACTIC_WORDS.test(card)) { issues.push({ index, reason: '出现了36计，这条链只能用四大脚本' }); continue; }
    const missing = MOTHER_FIELD_LABELS.filter(label => signature(cardField(card, label)).length < 4);
    if (missing.length) { issues.push({ index, reason: '缺少' + missing.join('、') }); continue; }
    const key = signature(cardField(card, '人货场切点')) + '|' + signature(cardField(card, '写作对象'));
    const mother = planningMotherText(card);
    const first = seen.find(s => s.key === key || textSimilarity(s.mother, mother) >= PLANNING_SIMILAR);
    if (first) issues.push({ index, reason: `和方向${first.index + 1}的人货场切点、人群时刻、写作对象几乎一样，只是换了说法` });
    else seen.push({ index, key, mother });
  }
  const flagged = new Set(issues.map(i => i.index));
  const soft: PlanningCardIssue[] = [];
  const add = (list: PlanningCardIssue[]) => { for (const i of list) if (!flagged.has(i.index)) { flagged.add(i.index); soft.push(i); } };
  if (options.hostFirst) add(cards.flatMap((card, index) => plansInterview(card)
    ? [{ index, reason: '安排了采访、街访或去问别人；改成出镜人自己讲、自己演示或实测，讲别人的事用出镜人自己真实接触过的经历', soft: true }] : []));
  add(subjectSpreadIssues(cards));
  add(elementSpreadIssues(cards));
  const history = (options.history ?? []).filter(Boolean);
  if (history.length) {
    add(cards.flatMap((card, index) => {
      const mine = planningHistoryLine(card);
      const hit = history.find(h => textSimilarity(h, mine) >= PLANNING_SIMILAR);
      return hit ? [{ index, reason: `和这个账号最近出过的方向「${hit.split('｜')[0]}」几乎一样，换一个没做过的人货场或人群时刻`, soft: true }] : [];
    }));
  }
  return [...issues, ...soft].sort((a, b) => a.index - b.index);
}

/** 只重写不合格的方向卡，合格卡一字不动。seeds：给要重写的卡配一组还没用过的素材组合（键是卡序号，从 0 起） */
export function planningCardRepair(markdown: string, issues: { index: number; reason: string }[], seeds?: Map<number, string>) {
  const blocks = markdown.split(/(?=^#{2,4}\s*方向\s*\d+)/m);
  const cardBlocks = blocks.map((block, i) => ({ block, i })).filter(({ block }) => /^#{2,4}\s*方向\s*\d+/.test(block));
  const targets = issues.flatMap(({ index, reason }) => {
    const hit = cardBlocks[index];
    if (!hit) return [];
    const card = hit.block.split(/\n(?=#{1,4}\s)/)[0];
    return [{ id: index + 1, reason, card, seed: seeds?.get(index) }];
  });
  if (!targets.length) return null;
  const kept = cardBlocks.filter((_, i) => !issues.some(issue => issue.index === i))
    .map(({ block }) => {
      const clean = block.normalize('NFKC').replace(/\*\*/g, '');
      const element = planningElement(clean);
      return cardField(clean, '人货场切点') + (element ? '（主元素' + element + '）' : '');
    }).filter(Boolean);
  const prompt = [
    '只重写下面这些不合格的方向卡，其他方向已经保留，不要输出。',
    PLANNING_DIVERGENCE_RULE,
    fourOnlyPlanningRouteRule(),
    '每张卡保留原来的方向编号、视频目的和本月条数（如有），按原卡的字段格式重写全部字段，且必须包含：\n' + PLANNING_MOTHER_FIELDS + '\n' + PLANNING_ELEMENT_FIELD,
    kept.length ? '已保留方向的人货场切点和主元素（新卡不得与它们相同或只换说法；要求换主角或换元素的，不能再用这里已经占多数的那一类人或那个元素）：' + kept.join('；') : '',
    // 2026-11-21 真实模型验收：要它回 JSON 时，卡片正文里的英文引号常让解析失败，补写整轮作废；改为直接回 Markdown
    '要重写的卡：\n\n' + targets.map(t => `【方向${t.id}】要改的原因：${t.reason}${t.seed ? `\n可以改用这组还没用过的素材（拍不出来可换成档案里相近的）：${t.seed}` : ''}\n原卡：\n${t.card.trim()}`).join('\n\n'),
    '直接输出重写后的卡片 Markdown：每张以「### 方向N：」开头，N 用原编号；只输出这几张卡，卡与卡之间不写别的内容。',
  ].filter(Boolean).join('\n\n');
  function apply(raw: string): string {
    const replies = new Map<number, string>();
    for (const part of raw.split(/(?=^#{2,4}\s*方向\s*\d+)/m)) {
      const id = Number(part.match(/^#{2,4}\s*方向\s*(\d+)/)?.[1]);
      const text = part.replace(/(?:\n\s*-{3,}\s*)+$/, '').trim();
      if (id && targets.some(t => t.id === id) && !replies.has(id) && text.split('\n').length > 2) replies.set(id, text);
    }
    if (!replies.size) return markdown;
    const result = [...blocks];
    for (const target of targets) {
      const next = replies.get(target.id);
      if (!next) continue;
      const { i } = cardBlocks[target.id - 1];
      const tail = blocks[i].slice(target.card.length);
      result[i] = next + (target.card.match(/\s*$/)?.[0] || '\n\n') + tail;
    }
    return result.join('');
  }
  return { prompt, apply };
}

/** 规划/方向链的策略校验：新链只认已注册四大脚本，历史记录无策略时不受影响。 */
export function isRouteAllowedByPolicy(key: string, settings: Pick<CreationSettings, 'routePolicy'> | undefined): boolean {
  if (!isPlanningFourOnlyPolicy(settings?.routePolicy)) return true;
  return key.startsWith('four:') && Boolean(fourScriptOfStructure(key.slice('four:'.length)));
}

/**
 * 内容规划、创作方向写进提示词的打法规则（2026-10-30）。
 * 手选优先，其次按用户设置的比例；新方案使用站点默认比例。
 * 两派只选一派，不叠加，各个方向都是这样。
 */
export function planRouteRule(p: { share?: number; picked?: string[] }): string {
  if (p.picked?.length) {
    const names = p.picked.map((k) => {
      const f = routeFields(k);
      return f.tactic !== AUTO_TACTIC ? `36计·${f.tactic}` : `四大脚本·${fourScriptOfStructure(f.structure)?.name ?? f.structure}`;
    });
    return `这批只用下面这些打法，没列的一概不用：${names.join('、')}。每个方向只用其中一派的一个，写的时候用这里的名字，一字不差。`;
  }
  const s = normalizeScriptShare(p.share ?? DEFAULT_SCRIPT_SHARE);
  if (s > 0) return `${tacticMixRule(s)}两派只选一派，不叠加。`;
  return '全部用 36 计：内容类型从 36 计清单里选一计写计名（事件怎么拍），不用四大脚本的结构名。两派只选一派，不叠加。';
}

export function routeAllocationRule(total: number, share: number | undefined, monthly: boolean, picked?: string[]) {
  const { scripts, tactics } = routeCounts(total, share);
  const unit = monthly ? '条本月排期' : '个创作方向';
  return [
    picked?.length ? planRouteRule({ picked }) : `本次 ${total} ${unit}，四大脚本 ${scripts}，36计 ${tactics}，按整数逐项落实。`,
    monthly ? '按各方向的本月条数累计，0 条备选不占名额。先分好本月排期，再写备选。' : '每个方向占一个名额。',
    '四大脚本按议题选择讲故事、晒过程、聊观点或教知识；每张卡填写「爆款元素：一个主元素｜具体看点与取材」。从成本、人群、反差、怀旧、头牌、最差、奇葩、荷尔蒙中选择适合账号的元素。流量、人设、变现都写。36计按素材选，有多个方向时分散打法。地名用于限定受众或现场，不自动选地域对比。每个方向只写一个内容类型。',
  ].join('\n');
}

/** 把未提供的经营成效当成已有案例，会把方向锁到根本拍不到的故事。 */
export function unverifiedPlanOutcome(card: string, known: string): boolean {
  return card.split(/[。！？\n]/u).some(line => {
    const claim = line.match(/起死回生|扭亏为盈|生意翻番|营业额翻倍|销量翻倍/u)?.[0];
    if (!claim || /(?:若有|如有|如果|是否|寻找|征集|先核实|先确认)/u.test(line)) return false;
    return !known.split(/[。！？\n]/u).some(fact => fact.includes(claim) && !/(?:不能|没有|不编|假设|举例)/u.test(fact));
  });
}

function hasPlanHook(value: string): boolean {
  // 「主元素是反差……」「主元素：反差」都认；元素名必须是八大爆款元素之一
  const hook = value.replace(/^\s*(?:主(?:爆款)?元素|核心元素)\s*(?:是|为|用)?\s*[：:|｜]?\s*/, '').trim();
  const element = VIRAL_ELEMENTS.find(e => hook.startsWith(e.name));
  return !!element && !hook.includes('【待确认') && hook.slice(element.name.length).replace(/[^\p{L}\p{N}]/gu, '').length >= 5;
}

/** 只补缺失的可拍看点，不让模型再重写已经符合配比的一批方向。 */
export function planHookRepair(markdown: string) {
  const blocks = markdown.split(/(?=^#{2,4}\s*方向\s*\d+)/m);
  const line = /^[\t -]*(?:\*\*)?爆款元素(?:\*\*)?\s*[:：][^\n]*/m;
  const missing = blocks.flatMap((block, i) => {
    const card = block.split(/\n#{1,4}\s/)[0];
    if (!/^#{2,4}\s*方向\s*\d+/.test(card) || !/内容类型[^\n]*(?:晒过程|教知识|讲故事|聊观点)/.test(card)) return [];
    if (/本月条数\*{0,2}\s*[:：]\s*0\s*条/.test(card)) return [];
    const hook = card.match(line)?.[0]?.replace(/^.*?[:：]\s*/, '') || '';
    return hasPlanHook(hook) ? [] : [{ id: i, card }];
  });
  if (!missing.length) return null;
  const prompt = '只补这些创作方向的爆款元素及可拍看点。尊重本轮资源和禁忌。每条只用一个元素（' + VIRAL_ELEMENTS.map(e => e.name).join('、') +
    '），evidence 写本方向真实可拍的动作及观众为什么想看，未知结果留待现场。删去预设的成绩、顾客反应或未经确认的经历，不写待填占位。仅返回 JSON {"hooks":[{"id":对应整数,"element":"八大元素之一","evidence":"这张卡的具体看点"}]}。\n' + JSON.stringify(missing);
  function apply(raw: string): string {
    try {
      const { hooks } = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
      if (!Array.isArray(hooks)) return markdown;
      const result = [...blocks];
      for (const { id, card } of missing) {
        const h = hooks.find(row => row?.id === id);
        if (!VIRAL_ELEMENTS.some(e => e.name === h?.element) || typeof h.evidence !== 'string') continue;
        const hook = h.element + '｜' + h.evidence.replace(/[\r\n]+/g, ' ').trim();
        if (!hasPlanHook(hook)) continue;
        const field = '- **爆款元素**：' + hook;
        result[id] = line.test(card) ? result[id].replace(line, () => field) : result[id].replace(/^[^\n]*内容类型[^\n]*$/m, label => label + '\n' + field);
      }
      return result.join('');
    } catch { return markdown; }
  }
  return { prompt, apply };
}

/**
 * 逐卡核对内容类型、爆款元素、未经确认的经营成果（2026-11-22）：和 planRouteIssue 同一套判定，
 * 但返回「第几张卡、什么问题」，交给 planningCardRepair 只改这几张，不再整份重写。
 */
export function planCardRouteIssues(text: string, monthly: boolean, known?: string): PlanningCardIssue[] {
  const options = routeOptions().filter(o => o.school === 'four');
  return planCards(text).flatMap((fields, index) => {
    if (known !== undefined && unverifiedPlanOutcome(fields, known)) return [{ index, reason: '用了资料里没有确认过的经营成果，改成可以实际调查的内容' }];
    const label = fields.match(/^[\t -]*内容类型\s*[:：]\s*(.+)$/m)?.[1]?.trim() ?? '';
    const compact = label.replace(/\s+/g, '');
    const four = options.filter(o => compact.includes(o.title.replace(/\s+/g, '')));
    if (four.length !== 1 || /36计/.test(compact)) return [{ index, reason: '内容类型要写成「四大脚本·」加一个完整结构名' }];
    const weight = monthly ? Number(fields.match(/^[\t -]*本月条数\s*[:：]\s*(\d+)\s*条/m)?.[1]) : 1;
    if (!Number.isSafeInteger(weight)) return [{ index, reason: '缺少本月条数' }];
    if (weight > 0 && !hasPlanHook(fields.match(/^[\t -]*爆款元素\s*[:：]\s*(.+)$/m)?.[1] ?? '')) return [{ index, reason: '爆款元素一栏要以八大元素之一开头，再写看点和镜头' }];
    return [];
  });
}

/** 内容规划排期表的一行（页面拼在提示词里：「方向3　人设型　2条」） */
export interface ScheduleRow { slot: number; role: string; n: number }

export function scheduleRowsOf(query: string): ScheduleRow[] {
  return [...query.matchAll(/^方向(\d+)[\s　]+(流量型|人设型|变现型)[\s　]+(\d+)条/gmu)].map(m => ({ slot: Number(m[1]), role: m[2], n: Number(m[3]) }));
}

/** 卡片的视频目的、本月条数和排期表对不上的，逐张挑出来（只改这两栏的说法交给补写，不由程序改正文） */
export function scheduleIssues(text: string, rows: ScheduleRow[]): PlanningCardIssue[] {
  if (!rows.length) return [];
  return planCards(text).flatMap((card, index) => {
    const id = Number(card.match(/^#{2,4}\s*方向\s*(\d+)/)?.[1]);
    const row = rows.find(r => r.slot === id);
    if (!row) return [];
    const role = card.match(/^[\t -]*视频目的\s*[:：]\s*(.+)$/m)?.[1] ?? '';
    const n = Number(card.match(/^[\t -]*本月条数\s*[:：]\s*(\d+)/m)?.[1]);
    return role.includes(row.role) && n === row.n ? [] : [{ index, reason: `排期表这一行是${row.role}、本月${row.n}条，视频目的和本月条数要照抄` }];
  });
}

/** 只数卡片中的内容类型，月度规划按实际排期加权，表格和推荐段不占名额。 */
export function planRouteIssue(text: string, total: number, share: number, monthly: boolean, picked: string[] = [], known?: string): string {
  const cards = text.normalize('NFKC').replace(/\*\*/g, '').split(/(?=^#{2,4}\s*方向\s*\d+)/m)
    .filter(card => /^#{2,4}\s*方向\s*\d+/.test(card));
  const options = routeOptions();
  const expected = routeCounts(total, share);
  let scripts = 0;
  let tactics = 0;
  const activeTactics: string[] = [];
  for (const [i, card] of cards.entries()) {
    const fields = card.split(/\n#{1,4}\s/)[0];
    if (known !== undefined && unverifiedPlanOutcome(fields, known)) return `方向${i + 1}使用了资料中尚未确认的经营成果，请改成可以实际调查的内容。`;
    const label = fields.match(/^[\t -]*内容类型\s*[:：]\s*(.+)$/m)?.[1]?.trim() ?? '';
    const compact = label.replace(/\s+/g, '');
    const four = options.filter(o => o.school === 'four' && compact.includes(o.title.replace(/\s+/g, '')));
    const tactic = GROWTH_TACTICS.filter(t => compact.includes(t.name.normalize('NFKC')) || new RegExp('第' + t.no + '计(?!\\d)').test(compact));
    // 四大脚本结构名可能含有36计的通用字眼；显式写了四大脚本时，不能把这类文字重叠误判成两派混用。
    const recognizedTactic = /四大脚本/.test(compact) && four.length ? [] : tactic;
    if (four.length + recognizedTactic.length !== 1 || (four.length && /36计/.test(compact)) || (recognizedTactic.length && /四大脚本/.test(compact))) return `方向${i + 1}的内容类型须填写一种可识别的结构或计名。`;
    const key = four[0]?.key ?? 'tactic:' + recognizedTactic[0].name;
    if (picked.length && !picked.includes(key)) return `方向${i + 1}用了手选清单以外的打法。`;
    const weight = monthly ? Number(fields.match(/^[\t -]*本月条数\s*[:：]\s*(\d+)\s*条/m)?.[1]) : 1;
    if (!Number.isSafeInteger(weight)) return `方向${i + 1}缺少本月条数。`;
    if (four.length && weight > 0) {
      const hook = fields.match(/^[\t -]*爆款元素\s*[:：]\s*(.+)$/m)?.[1] ?? '';
      if (!hasPlanHook(hook)) return `方向${i + 1}的四大脚本缺少爆款元素和可拍的看点。`;
    }
    if (four.length) scripts += weight;
    else { tactics += weight; if (weight > 0) activeTactics.push(key); }
    if (!picked.length && ((share === 100 && !four.length) || (share === 0 && four.length))) return `方向${i + 1}的派别不符合本次全选设置。`;
  }
  if (!picked.length && activeTactics.length >= 3 && new Set(activeTactics).size === 1) return '本轮多个36计方向全部沿用同一计，请根据各自的素材更换打法和看点。';
  if (scripts + tactics !== total || (!picked.length && scripts !== expected.scripts)) {
    return `实际四大脚本 ${scripts}、36计 ${tactics}。` + routeAllocationRule(total, share, monthly, picked);
  }
  return '';
}

/** 提示词里写明的规则，内容规划、创作方向、脚本共用，保证三处说的是同一件事 */
export const ONE_SCHOOL_RULE = '一条内容只用一派：四大脚本（讲怎么讲）和 36 计（怎么拍）不叠加。用了 36 计，策略卡第一条写「用的计：36计·第N计 计名」；用了四大脚本，策略卡第一条写「用的脚本：四大脚本·具体结构名」。';
