// 2026-11-21 产品方：内容规划、创作方向彻底不用 36 计，默认只用四大脚本；方向围绕人货场发散，不靠打法凑差异。
// 从它们出发的选题、脚本、分镜全程沿用四大脚本；历史 36 计内容和独立入口不受影响。
import { describe, expect, it } from 'vitest';
import {
  isPlanningFourOnlyPolicy, mergeCreationSettings, normalizePlanningFourOnlySettings, planningFourOnlyPolicy,
  resolveCreationSettings, FOUR_SCRIPT_CHOICES,
} from '@/lib/creation-settings';
import { canonicalFourScriptLabels, planningCardIssues, planningCardRepair, planRouteIssue, FOUR_ONLY_TOPIC_RULE } from '@/lib/script-route';
import { buildContentPlanPrompt, monthlyRepairPlan } from '@/lib/content-plan';
import { buildDirectionPrompt } from '@/lib/direction';
import { resolveMix } from '@/lib/content-mix';
import { topicCreationSettings } from '@/lib/boards/topic-query';
import { directionSeedOf } from '@/lib/direction-seed';
import { buildStoryboardPrompt } from '@/lib/storyboard-standards';

const policy = planningFourOnlyPolicy('direction');
const four = FOUR_SCRIPT_CHOICES.find(c => c.name === '晒过程·过程展示')!;

// 2026-11-22：一批里同一个主元素最多占四成（软问题），测试卡按序号轮换元素，免得主角测试被元素集中带偏
const ELEMENTS = ['成本', '反差', '人群', '怀旧', '最差', '头牌'];
const card = (n: number, pgp: string, writer: string, extra = '') => [
  `### 方向${n}：方向${n}`,
  '- **视频目的**：流量型',
  `- **人货场切点**：${pgp}`,
  '- **目标人群与时刻**：附近上班族中午赶时间的时候',
  `- **写作对象**：${writer}`,
  '- **证据/待取材**：待观察：拍午高峰出餐的计时记录',
  `- **爆款元素**：${ELEMENTS[(n - 1) % ELEMENTS.length]}｜镜头里数出每份用料`,
  '- **内容类型**：四大脚本·晒过程·过程展示',
  '- **内容方向**：午高峰后厨出餐的门道',
  extra,
].filter(Boolean).join('\n') + '\n\n';

describe('四大脚本专用策略随设置走', () => {
  it('只认 v1 的策略标识，合并、持久化都保留', () => {
    expect(isPlanningFourOnlyPolicy(policy)).toBe(true);
    expect(isPlanningFourOnlyPolicy({ id: 'planning-four-only', version: 2, origin: 'direction' })).toBe(false);
    expect(mergeCreationSettings({ topic: 'a' }, { routePolicy: policy }).routePolicy).toEqual(policy);
  });

  it('策略链上残留的计名被清掉，四大脚本结构保留', () => {
    const s = normalizePlanningFourOnlySettings({ routePolicy: policy, tactic: '反向操作', structure: four.structure });
    expect(s.tactic).toBeUndefined();
    expect(s.structure).toBe(four.structure);
    expect(s.scriptType).toBe(four.scriptType);
    const resolved = resolveCreationSettings({ from: '创作方向', settings: { routePolicy: policy, tactic: '反向操作', structure: four.structure, scriptType: four.scriptType } });
    expect(resolved.tactic).toBeUndefined();
    expect(resolved.structure).toBe(four.structure);
  });

  it('没有策略的旧记录照旧：计名不被清掉', () => {
    const resolved = resolveCreationSettings({ from: '选题策划', settings: { tactic: '反向操作' } });
    expect(resolved.tactic).toBe('反向操作');
    expect(resolved.routePolicy).toBeUndefined();
  });
});

describe('提示词：先人货场母题，最后才选四大脚本结构', () => {
  const dir = buildDirectionPrompt({ purposes: ['store'], formats: ['any'], count: 10, depth: 'quick', industry: '社区面馆' });
  const plan = buildContentPlanPrompt({
    lastMonth: '1-4', recordedLastMonth: null, count: 8, focus: [], events: '', notes: '',
    resolved: resolveMix(null, null, ''), industry: '社区面馆', today: new Date(2026, 10, 21),
  });
  it.each([['创作方向', dir], ['内容规划', plan]])('%s：有母题字段和伪差异规则，没有 36 计', (_name, p) => {
    for (const field of ['人货场切点', '目标人群与时刻', '写作对象', '证据/待取材']) expect(p).toContain(field);
    expect(p).toContain('以下都算伪差异');
    expect(p).toContain('本链路只允许四大脚本');
    expect(p).not.toMatch(/36计·第N计|第\d+计 \*\*|四大脚本 \d+，36计/);
  });
  it('内容规划不再要求 15～20 个方向凑数', () => {
    expect(plan).not.toContain('方向必须写满 15～20 个');
    expect(plan).toContain('最多再写 3 个备选方向');
  });
});

describe('方向卡验收：母题齐全、无 36 计、无伪差异', () => {
  it('合格的一批没有问题', () => {
    const text = card(1, '老板×手擀面×后厨', '赶时间的上班族') + card(2, '学徒×卤料×早市采购', '想学手艺的年轻人');
    expect(planningCardIssues(text)).toEqual([]);
    expect(planRouteIssue(text, 2, 100, false)).toBe('');
  });
  it('缺母题字段、写了 36 计、同一人货场只换说法，都被挑出来', () => {
    const missing = card(1, '老板×手擀面×后厨', '赶时间的上班族').replace(/- \*\*写作对象\*\*：[^\n]*\n/, '');
    const tactic = card(2, '学徒×卤料×早市', '年轻人', '- **拍法**：36计·第1计 反向操作');
    const dup = card(3, '老板×手擀面×后厨', '赶时间的上班族');
    const ok = card(4, '老板×手擀面×后厨', '赶时间的上班族');
    const issues = planningCardIssues(missing + tactic + dup + ok);
    expect(issues.map(i => i.index)).toEqual([0, 1, 3]);
    expect(issues[0].reason).toContain('写作对象');
    expect(issues[1].reason).toContain('36计');
    expect(issues[2].reason).toContain('方向3');
  });
  it('只重写不合格的卡，合格卡一字不动', () => {
    const head = '# 本轮方向\n\n';
    const good = card(1, '老板×手擀面×后厨', '赶时间的上班族');
    const bad = card(2, '老板×手擀面×后厨', '赶时间的上班族');
    const tail = '### 我推荐先做：方向1「方向1」\n- **为什么是它**：素材现成\n';
    const text = head + good + bad + tail;
    const repair = planningCardRepair(text, planningCardIssues(text))!;
    expect(repair.prompt).toContain('老板×手擀面×后厨');
    // 2026-11-21 真实模型验收：回 JSON 时正文里的英文引号让解析失败，补写整轮作废；改成直接回 Markdown
    const next = card(2, '熟客×外带汤底×下雨天门口', '下雨不想出门的"老客"').trim();
    const fixed = repair.apply('好的，重写如下：\n\n' + next + '\n\n---\n');
    expect(fixed.startsWith(head + good)).toBe(true);
    expect(fixed).toContain(next);
    expect(fixed.endsWith(tail)).toBe(true);
    expect(planningCardIssues(fixed)).toEqual([]);
    // 编号对不上、或只回了一个标题的，不采用
    expect(repair.apply('### 方向9：别的\n- **视频目的**：流量型\n- **写作对象**：路人')).toBe(text);
    expect(repair.apply('### 方向2：只有标题')).toBe(text);
  });
  it('「四大脚本·揭秘型」补成完整名称，已写全的不动', () => {
    expect(canonicalFourScriptLabels('- **内容类型**：四大脚本·揭秘型\n- **内容类型**：四大脚本·过程展示')).toBe('- **内容类型**：四大脚本·教知识·揭秘型\n- **内容类型**：四大脚本·晒过程·过程展示');
    expect(canonicalFourScriptLabels('四大脚本·教知识·揭秘型')).toBe('四大脚本·教知识·揭秘型');
    expect(planRouteIssue(canonicalFourScriptLabels(card(1, '老板×面×后厨', '上班族').replace('四大脚本·晒过程·过程展示', '四大脚本·过程展示')), 1, 100, false)).toBe('');
  });
});

describe('主角集中度：只定点补写，不算不合格', () => {
  // 母题摘要要各不相同，才只测主角集中度（不触发伪差异）
  const MOMENTS = ['早上赶地铁', '午休点外卖', '下班顺路', '周末带娃', '下雨不想出门', '深夜加班'];
  const subjects = (names: string[]) => names.map((n, i) => card(i + 1, `${n}（本店）× 第${i}号货品${'甲乙丙丁戊己'[i]} × 第${i}号场景`, MOMENTS[i] + '的' + '甲乙丙丁戊己'[i] + '类客人')).join('');
  it('同一主角超过一半，多出来的卡被挑出来换人，标成软问题', () => {
    const issues = planningCardIssues(subjects(['主厨老王', '主厨老王', '熟客', '主厨老王', '主厨老王', '供货方']));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ index: 4, soft: true });
    expect(issues[0].reason).toContain('主厨老王');
    expect(issues[0].reason).toContain('出镜人');
  });
  it('6 张以上主角少于 3 种也要换一个', () => {
    const issues = planningCardIssues(subjects(['老板', '老板', '老板', '熟客', '熟客', '熟客']));
    expect(issues).toHaveLength(1);
    expect(issues[0].soft).toBe(true);
  });
  it('主角分散的批次没有问题；不到 4 张不检查', () => {
    expect(planningCardIssues(subjects(['老板', '熟客', '供货方', '老板', '街坊', '员工']))).toEqual([]);
    expect(planningCardIssues(subjects(['老板', '老板', '老板']))).toEqual([]);
  });
  it('提示词写明主角轮换和八大元素', () => {
    const p = buildDirectionPrompt({ purposes: ['store'], formats: ['any'], count: 10, depth: 'quick', industry: '社区面馆' });
    expect(p).toContain('主角至少用到 3 类不同角色');
    // 不再给通用主角清单（2026-11-22）：人货场只从这个账号自己的素材里来
    expect(p).not.toContain('隔壁商户');
    expect(p).not.toContain('打烊后');
    expect(p).not.toContain('串串');
    expect(p).toContain('不要用成交理由或计名当元素');
  });
});

// 2026-11-21 查实：Dify「开物」系统提示词里另有 17 个成交理由和 36 计清单，模型会把「专业强」「地域差异」填进元素栏
describe('爆款元素栏：只认八大元素，「主元素是X」也认', () => {
  const one = (hook: string) => '### 方向1：进店路线\n- **内容类型**：四大脚本·晒过程·过程展示\n- **爆款元素**：' + hook + '\n';
  it('元素名开头或「主元素是X」都算有看点', () => {
    expect(planRouteIssue(one('成本｜镜头里数出一份串串用了多少料'), 1, 100, false)).toBe('');
    expect(planRouteIssue(one('主元素是反差（以为很辣，其实辣度能调）'), 1, 100, false)).toBe('');
    expect(planRouteIssue(one('主元素：人群，学生请客这个场景'), 1, 100, false)).toBe('');
  });
  it('成交理由、36 计计名、认知类说法当元素名，判为缺少看点', () => {
    for (const bad of ['专业强｜9年手艺', '便利性｜摊位好找', '地域差异｜成都和南乐', '主元素是反认知，你以为川味就是辣']) {
      expect(planRouteIssue(one(bad), 1, 100, false), bad).toContain('缺少爆款元素');
    }
  });
  it('两个上游提示词的元素栏都写死起头格式，不再点名列出错词', () => {
    const plan = buildContentPlanPrompt({
      lastMonth: '1-4', recordedLastMonth: null, count: 8, focus: [], events: '', notes: '',
      resolved: resolveMix(null, null, ''), industry: '社区面馆', today: new Date(2026, 10, 21),
    });
    const dir = buildDirectionPrompt({ purposes: ['store'], formats: ['any'], count: 10, depth: 'quick', industry: '社区面馆' });
    for (const p of [plan, dir]) {
      expect(p).toContain('开头直接写一个元素名，只能是八大爆款元素之一');
      expect(p).not.toMatch(/专业强|便利性|案例多|稀缺唯一|地域差异/);
    }
  });
  it('生成后检查：主角集中只补写，不把整份判失败', () => {
    const src = require('node:fs').readFileSync('lib/generation-processing.ts', 'utf8') as string;
    expect(src).toMatch(/cardIssues\(text\)\.filter\(c => !c\.soft\)/);
    expect(src).toMatch(/if \(!check\(spread\)\) fullResponse = spread;/);
  });
});

describe('月度修正版：四大脚本专用时带母题字段', () => {
  it('缺母题字段的卡不收；收齐后全部是四大脚本且母题齐全', () => {
    const resolved = resolveMix(null, null, '');
    const plan = monthlyRepairPlan(8, resolved.mix, 100, [], '2026年11月', true);
    const slots = [...plan.prompt.matchAll(/^(\d+) (?:流量型|变现型|人设型) (四大脚本|36计) \d+条$/gm)];
    expect(slots.every(m => m[2] === '四大脚本')).toBe(true);
    expect(slots.length).toBeLessThanOrEqual(11);
    const cards = slots.map((m, i) => ({
      slot: Number(m[1]), title: '取材范围' + i, route: '晒过程·过程展示', element: ELEMENTS[i % ELEMENTS.length], hook: '镜头里数出每份用料', scope: '后厨和出餐口', why: '素材每天都有',
      pgp: '人' + i + '×货' + i + '×场' + i, moment: ['早上赶地铁','午休点外卖','下班顺路','周末带娃','下雨天','深夜加班','开学季','发工资那天','换季','节前采购','体检后','搬新家'][i] + '的时候', writer: ['学生','宝妈','上班族','老人','游客','同行','新手','熟客','白领','家长','情侣','外卖骑手'][i] + '这类读者', evidence: '待观察：拍出餐计时',
    }));
    const noMother = cards.map(c => ({ ...c, pgp: '' }));
    expect(plan.render(JSON.stringify({ cards: noMother, strategy: '按人货场拉开', avoid: ['不拍甩卖'] }))).toBeNull();
    const result = plan.render(JSON.stringify({ cards, strategy: '按人货场拉开', avoid: ['不拍甩卖'] }))!;
    expect(result).toContain('- **人货场切点**：人0×货0×场0');
    expect(planRouteIssue(result, 8, 100, true)).toBe('');
    expect(planningCardIssues(result)).toEqual([]);
  });
});

describe('下游沿用四大脚本', () => {
  const reference = card(1, '老板×手擀面×后厨', '赶时间的上班族');
  const topicInput = {
    keyword1: '', personalRequirement: '', sourceReference: reference, selectedPlatforms: ['抖音'], selectedTracks: [], selectedContentTypes: [], selectedStyles: [],
    selectedElements: [], selectedDealReasons: [], topicRole: '按配比' as const, topicCount: 5, tactic: '反向操作', creatorContext: null, directionSeed: true,
  };
  it('选题：策略链上改路线、页面残留计名都不生效，结构沿用方向卡', () => {
    const s = topicCreationSettings({ ...topicInput, routeExplicit: true, autoSettings: { routePolicy: policy, tactic: '反向操作' } });
    expect(s.tactic).toBeUndefined();
    expect(s.structure).toBe(four.structure);
    expect(s.routePolicy).toEqual(policy);
  });
  it('选题：没有策略的旧方向照旧可以改用页面选的计', () => {
    const s = topicCreationSettings({ ...topicInput, routeExplicit: true, autoSettings: {} });
    expect(s.tactic).toBe('反向操作');
  });
  it('方向种子带上人货场母题，选题不能改', () => {
    const seed = directionSeedOf(reference)!;
    expect(seed).toContain('人货场切点（不能改）：老板×手擀面×后厨');
    expect(seed).toContain('写作对象（不能改）：赶时间的上班族');
    expect(seed).toContain('指定脚本结构（不能改）：四大脚本·晒过程·过程展示');
  });
  it('选题规则在方向卡没写结构时也只给四大脚本', () => {
    expect(FOUR_ONLY_TOPIC_RULE).toContain('不得写36计');
  });
  it('分镜：策略链不提 36 计的节点要求', () => {
    const base = { scriptContent: '开头：今天中午数一数一碗面用了多少料', platform: '抖音', duration: '60秒', contentType: 'auto', visualStyle: 'bright', visualStyleLabel: '明亮', additionalInfo: '' };
    expect(buildStoryboardPrompt({ ...base, fourOnly: true })).not.toContain('起号 36 计');
    expect(buildStoryboardPrompt(base)).toContain('起号 36 计');
  });
});
