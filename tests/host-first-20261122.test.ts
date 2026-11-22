// 2026-11-22 线上：内容规划 → 选题 → 脚本这条链总在「街头采访老板、问路人」，选题要 5 条只出 1～2 条，
// 还自己加上「郑州老板 vs 南乐老板」的两地对比。产品方：默认由出镜人（IP 本人）自己讲，用户自己要采访才采访。
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HOST_FIRST_RULE, plansInterview, userAskedInterview } from '@/lib/host-first';
import { PLANNING_DIVERGENCE_RULE, PLANNING_MOTHER_FIELDS, planningCardIssues, fourOnlyPlanningRouteRule, FOUR_ONLY_TOPIC_RULE } from '@/lib/script-route';
import { buildDirectionPrompt } from '@/lib/direction';
import { buildContentPlanPrompt } from '@/lib/content-plan';
import { resolveMix } from '@/lib/content-mix';
import { directionSeedOf } from '@/lib/direction-seed';
import { creativeCraftRules } from '@/lib/creative-craft';
import { buildAdaptiveScriptPrompt } from '@/lib/script-design';
import { roleBrief } from '@/lib/content-roles';
import { elementStackRule, VIRAL_ELEMENTS } from '@/lib/viral-elements';
import { directionAnglesPrompt, directionTopicContext } from '@/lib/direction-topic-plan';

// 线上那份内容规划里的一张卡（档案名已去掉）
const liveCard = [
  '### 方向4：县城老板被坑过后最怕什么',
  '- **视频目的**：流量型',
  '- **人货场切点**：实体店老板（顾客）× 本土化实战代运营 × 本地',
  '- **目标人群与时刻**：本地的实体店老板，在被同行坑过的状态下，看到任何代运营的第一反应是又来割韭菜的',
  '- **写作对象**：讲给被坑过、现在不敢信任何人的县城老板听',
  '- **证据/待取材**：待采访：街头问本地老板「你被代运营坑过吗」；或回忆你接待咨询时老板提到的被坑经历',
  '- **内容类型**：四大脚本·教知识·案例型',
  '- **内容方向**：通过街头采访或真实咨询片段，展示县城老板被坑的典型套路',
  '- **爆款元素**：最差｜被坑是县城老板的集体创伤',
].join('\n');

describe('用户本人要不要采访：只看用户写的话', () => {
  it('用户明确要采访、街访才算；说了不要采访不算；AI 写的方向卡不传进来', () => {
    expect(userAskedInterview(['这期想拍一个街头采访'])).toBe(true);
    expect(userAskedInterview(['想涨粉曝光 大流量'])).toBe(false);
    expect(userAskedInterview(['不要采访，我自己讲'])).toBe(false);
    expect(userAskedInterview([undefined, ''])).toBe(false);
    expect(userAskedInterview([], '街头采访')).toBe(true);
  });
  it('认得出卡片里安排的采访', () => {
    expect(plansInterview(liveCard)).toBe(true);
    expect(plansInterview('- **证据/待取材**：待实测：出镜人自己翻后台，拍三个月的咨询记录')).toBe(false);
  });
});

describe('源头一：方向卡的证据栏和发散规则不再提示「待采访」', () => {
  const dir = buildDirectionPrompt({ purposes: ['fans'], formats: ['any'], count: 12, depth: 'quick', industry: '代运营' });
  const plan = buildContentPlanPrompt({ lastMonth: '1-4', recordedLastMonth: null, count: 15, focus: ['fans'], events: '', notes: '想要涨粉曝光 大流量', resolved: resolveMix(null, null, ''), industry: '代运营', today: new Date(2026, 10, 22) });
  it.each([['字段', PLANNING_MOTHER_FIELDS], ['发散规则', PLANNING_DIVERGENCE_RULE], ['结构规则', fourOnlyPlanningRouteRule()], ['选题结构规则', FOUR_ONLY_TOPIC_RULE], ['创作方向', dir], ['内容规划', plan]])('%s里没有「待采访」，写明不安排采访', (_n, text) => {
    expect(text).not.toContain('待采访');
    expect(text).not.toMatch(/待观察\/待采访/);
  });
  it('证据栏改成出镜人自己拿得出来的证据', () => {
    expect(PLANNING_MOTHER_FIELDS).toContain('出镜人自己拿得出来的证据');
    expect(PLANNING_MOTHER_FIELDS).toContain('由出镜人来讲，不去采访');
  });
  it('生成后核对：卡里安排了采访的标成软问题，交给定点补写', () => {
    const issues = planningCardIssues(liveCard, { hostFirst: true });
    expect(issues.some(i => i.soft && i.reason.includes('采访'))).toBe(true);
    expect(planningCardIssues(liveCard).some(i => i.reason.includes('采访'))).toBe(false);
  });
});

describe('源头二：方向种子不再把证据栏锁死带进选题', () => {
  it('证据栏变成可换的参考，并写明采访改成出镜人自己讲', () => {
    const seed = directionSeedOf(liveCard)!;
    expect(seed).not.toContain('证据/待取材（不能改）');
    expect(seed).toContain('证据参考（可换；写着采访、街访、问别人的，改成出镜人自己讲、演示或实测）');
  });
});

describe('源头三：采访模板只看用户本人的话，不看 AI 写的卡', () => {
  it('卡片里有「采访」、用户没要：不启用【采访落地】', () => {
    expect(creativeCraftRules({ selected: liveCard, userWords: '想要涨粉曝光' })).not.toContain('【采访落地】');
    expect(creativeCraftRules({ selected: liveCard, userWords: '这期做街头采访' })).toContain('【采访落地】');
  });
  it('脚本：选题里写着采访、用户没要——改成出镜人自己讲，不写主持人主问和受访者占位', () => {
    const p = buildAdaptiveScriptPrompt({ topic: '县城老板听到报价第一句追问什么', platform: '抖音', duration: 'AI推荐', context: '', source: liveCard, requirements: '', settings: { focusContent: liveCard } });
    expect(p).toContain('不安排采访、街访');
    expect(p).toContain('改成出镜人自己讲');
    expect(p).not.toContain('写主持人主问、至少两条');
    expect(p).not.toContain('【采访落地】');
    const asked = buildAdaptiveScriptPrompt({ topic: 't', platform: '抖音', duration: 'AI推荐', context: '', source: '', requirements: '这条要街头采访三个老板', settings: {} });
    // 2026-11-22 产品方：用户要了采访，脚本也不写主持人主问和受访者占位（真去采访拍不了，也不这么做）
    expect(asked).not.toContain('写主持人主问、至少两条');
    expect(asked).not.toContain('【采访落地】');
    expect(asked).toContain('【口播写全');
  });
});

describe('源头四：选题格式和选题策划器', () => {
  it('选题格式不再要「采访稿要给可直接问出口的问题」「受访者回答」', () => {
    const src = fs.readFileSync('lib/boards/topic-query.ts', 'utf8');
    expect(src).not.toContain('采访稿要给可直接问出口的问题');
    expect(src).not.toContain('受访者回答写「保留现场原话」');
  });
  it('选题策划器：出镜人自己讲时把规则放在最前，不再分出「可采访」那一组', () => {
    const src = fs.readFileSync('lib/direction-topic-plan.ts', 'utf8');
    expect(src).toContain('context.hostFirst ? [HOST_FIRST_RULE');
    expect(src).toContain('const briefs = context.hostFirst ?');
    const ctx = directionTopicContext(liveCard, undefined, '一人全包', [], [], '', 1, true)!;
    expect(ctx.hostFirst).toBe(true);
  });
});

describe('源头五、六：36 计的拍法和两地对比', () => {
  it('四大脚本链的脚本不给 36 计的结构例子（街头采访、整蛊、地域差异）', () => {
    // 2026-11-22 口径统一：街头采访、整蛊、地域差异已从「流量型是什么」的结构例子里挪走（仍在 36 计清单里），非四大脚本链也不再给
    expect(roleBrief('流量型')).not.toMatch(/街头采访：|整蛊反转：|地域差异：/);
    const four = roleBrief('流量型', undefined, { fourOnly: true });
    expect(four).not.toMatch(/街头采访：|整蛊反转：|地域差异：/);
    expect(four).toContain('只用上面定好的四大脚本结构');
  });
  it('反差元素不再自动带出两地对照', () => {
    expect(elementStackRule(2)).toContain('不自动拿两地或两类人做对照');
    expect(VIRAL_ELEMENTS.find(e => e.name === '反差')!.hook).toContain('不自动拿两个地方的人做对照');
    expect(HOST_FIRST_RULE).toContain('不自动做两地');
  });
});

describe('选题条数：策划剩得少也按要求的条数写', () => {
  it('策划只剩 1 条、要 5 条：成稿写 5 条，其余 4 条按同样标准补写', () => {
    const ctx = directionTopicContext(liveCard, undefined, '一人全包')!;
    const plan = { title: '被坑一次要多久才敢再试', element: 'worst', material: '出镜人复盘', question: '为什么不敢再试', shoot: '出镜人口播', payoff: '讲清顾虑' };
    const p = directionAnglesPrompt(ctx, [plan], 7, 5);
    expect(p).toContain('本轮写 5 条');
    expect(p).toContain('再按同样的格式和标准补写 4 条');
  });
  it('策划够数时不补写', () => {
    const ctx = directionTopicContext(liveCard, undefined, '一人全包')!;
    const plans = Array.from({ length: 5 }, (_, i) => ({ title: '题' + i, element: 'worst', material: 'm', question: 'q' + i, shoot: 's', payoff: 'p' }));
    expect(directionAnglesPrompt(ctx, plans, 7, 5)).not.toContain('补写');
  });
});

describe('服务端统一拼上「出镜人自己讲」', () => {
  it('只看用户本人写的话判断；规则拼在提示词最后；选题续写也带上', () => {
    const src = fs.readFileSync('app/api/dify/stream/route.ts', 'utf8');
    // 2026-11-22 产品方：脚本一律出镜人自己讲，用户要了采访也一样；规则按板块取（脚本用口播写全的版本）
    expect(src).toContain("const hostFirst = body.taskType === '脚本生成' || HOST_FIRST_TASKS.has(body.taskType) && !userAskedInterview([");
    expect(src).toContain('const hostRule = hostFirstRuleFor(body.taskType);');
    expect(src).toContain("query += '\\n\\n' + hostRule;");
    expect(src).toContain("continued + '\\n\\n' + hostRule");
    expect(src).toContain('hostFirst, ...planningSeedInfo');
  });
});
