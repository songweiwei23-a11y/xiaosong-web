// 2026-11-22 创作方向 / 内容规划同质化整改：先盘点、再组合、后创作；账号近况；语义校验；只定点修、不整份重写。
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { roleKindOf, textSimilarity } from '@/lib/planning-roles';
import { planningCardIssues, planningCardRepair, planCardRouteIssues, scheduleIssues, scheduleRowsOf, PLANNING_DIVERGENCE_RULE } from '@/lib/script-route';
import { planningHistoryBlock, planningHistoryOf } from '@/lib/planning-history';
import { renderSeedBlock, samplePlanningSeeds, seedLine, type PlanningInventory } from '@/lib/planning-matrix';
import { extractInventory, inventoryHash, mergeUpdates, parseInventoryReply } from '@/lib/planning-inventory';
import { accountUpdatesBlock, activeUpdates, parseUpdateInput, UPDATE_SCOPE_BY_TASK, type AccountUpdate } from '@/lib/account-updates';
import { fillPlanningSeedSlot, PLANNING_SEED_SLOT } from '@/lib/planning-seed-slot';
import { buildPlanningSeeds } from '@/lib/planning-seed-server';
import { buildDirectionPrompt } from '@/lib/direction';
import { buildContentPlanPrompt, planMissingRowsRepair, PLAN_CARD_MAX } from '@/lib/content-plan';
import { resolveMix } from '@/lib/content-mix';
import { referenceTone } from '@/lib/creator-context';
import { manifestOf } from '@/lib/context-manifest';
import { loadAccountUpdates } from '@/lib/account-updates-load';

const card = (n: number, o: { pgp: string; moment?: string; writer?: string; element?: string; title?: string; type?: string; role?: string; count?: number }) => [
  `### 方向${n}：${o.title ?? '方向' + n}`,
  `- **视频目的**：${o.role ?? '流量型'}`,
  `- **人货场切点**：${o.pgp}`,
  `- **目标人群与时刻**：${o.moment ?? '附近上班族中午赶时间的时候' + n}`,
  `- **写作对象**：${o.writer ?? '第' + n + '类读者'}`,
  '- **证据/待取材**：待观察：拍出餐计时',
  `- **内容类型**：${o.type ?? '四大脚本·晒过程·过程展示'}`,
  `- **爆款元素**：${o.element ?? ['成本', '反差', '人群', '怀旧', '最差', '头牌'][(n - 1) % 6]}｜镜头里数出每份用料`,
  ...(o.count !== undefined ? [`- **本月条数**：${o.count} 条`] : []),
].join('\n') + '\n\n';

const inventory: PlanningInventory = {
  people: [
    { name: '主厨老王', kind: '出镜人', status: '已确认' },
    { name: '学徒小李', kind: '员工', status: '已确认' },
    { name: '每周来三次的熟客', kind: '熟客', status: '待取材' },
    { name: '下班顺路的上班族', kind: '顾客', status: '已确认' },
    { name: '送羊肉的供货商', kind: '供货方', status: '待取材' },
  ],
  goods: [
    { name: '一元串串', kind: '招牌', status: '已确认' },
    { name: '川味烧烤', kind: '主营', status: '已确认' },
    { name: '手工红油', kind: '工艺', status: '已确认' },
    { name: '价格带：人均30-50元', kind: '价格带', status: '已确认' },
  ],
  places: [{ name: '夜市摊位', kind: '场景', status: '已确认' }, { name: '后厨', kind: '场景', status: '已确认' }],
  moments: [
    { name: '辣度能不能调', kind: '客人常问', status: '已确认' },
    { name: '怕不卫生', kind: '客人担心', status: '已确认' },
    { name: '一个人吃怎么点', kind: '客人常问', status: '已确认' },
  ],
};

describe('主角先归成角色类别再比', () => {
  it('同一类人换个叫法算同一类', () => {
    expect(new Set(['南乐濮阳实体店老板', '一个本地老板', '你自己', '主厨老王'].map(roleKindOf))).toEqual(new Set(['出镜人']));
    expect(roleKindOf('第一次来的顾客')).toBe('新客');
    expect(roleKindOf('老顾客张姐')).toBe('熟客');
    expect(roleKindOf('送菜的菜农')).toBe('供货方');
  });
  it('线上那种 18 张里 17 张是「老板」的写法，现在会被挑出来', () => {
    const names = ['南乐濮阳实体店老板', '一个本地老板', '你自己', '南乐实体店老板', '濮阳老板', '开了十年的老店老板', '县城服装店老板娘', '本地餐馆老板'];
    const text = names.map((n, i) => card(i + 1, { pgp: `${n} × 第${i}种货 × 第${i}个场景`, moment: ['早上', '中午', '下午', '晚上', '周末', '节前', '月初', '雨天'][i] + '刷到同行视频的时候', writer: '甲乙丙丁戊己庚辛'[i] + '类读者' })).join('');
    const soft = planningCardIssues(text).filter(i => i.soft && i.reason.includes('出镜人'));
    expect(soft.length).toBe(4);
  });
});

describe('伪差异按意思比，不再只认完全相同', () => {
  it('换几个字的同一母题被挑出来', () => {
    const a = card(1, { pgp: '主厨老王 × 一元串串 × 夜市摊位', moment: '下班路过想吃口热的时候', writer: '下班顺路的上班族' });
    const b = card(2, { pgp: '主厨老王×一元串串×夜市的摊位', moment: '下班路过想吃点热的时候', writer: '下班顺路的上班族们' });
    const c = card(3, { pgp: '学徒小李 × 手工红油 × 后厨', moment: '担心外面红油不干净的时候', writer: '带孩子的宝妈' });
    const issues = planningCardIssues(a + b + c);
    expect(issues.map(i => i.index)).toEqual([1]);
    expect(issues[0].soft).toBeFalsy();
    expect(textSimilarity('主厨老王×一元串串×夜市摊位', '学徒小李×手工红油×后厨')).toBeLessThan(0.3);
  });
  it('和近期已出几乎一样的卡标成软问题；主元素超过四成也是软问题', () => {
    const cards = [0, 1, 2, 3, 4].map(i => card(i + 1, {
      pgp: ['主厨老王 × 一元串串 × 夜市摊位', '学徒小李 × 手工红油 × 后厨', '熟客张姐 × 川味烧烤 × 摊位旁的小桌', '供货商老周 × 羊肉 × 凌晨的批发市场', '上班族小陈 × 套餐 × 写字楼楼下'][i],
      moment: ['下班路过', '担心卫生', '周末聚餐', '问肉从哪来', '中午赶时间'][i] + '的时候', writer: ['上班族', '宝妈', '熟客', '吃货', '白领'][i] + '这类读者', element: '成本', title: ['一元串串怎么赚钱', '红油自己熬', '熟客的固定座', '羊肉从哪来', '午饭十分钟'][i],
    })).join('');
    const history = planningHistoryOf([card(1, { pgp: '主厨老王 × 一元串串 × 夜市摊位', moment: '下班路过的时候', writer: '上班族这类读者', title: '一元串串怎么赚钱' })]).map(h => h.line);
    const issues = planningCardIssues(cards, { history });
    expect(issues.every(i => i.soft)).toBe(true);
    expect(issues.find(i => i.index === 0)?.reason).toContain('最近出过的方向');
    expect(issues.filter(i => i.reason.includes('主爆款元素又是「成本」')).length).toBe(3);
  });
});

describe('近期已出清单', () => {
  const results = [card(1, { pgp: '主厨老王 × 一元串串 × 夜市摊位', title: '一元串串怎么赚钱', element: '成本' }) + card(2, { pgp: '学徒小李 × 红油 × 后厨', title: '降温后棚子里的火锅', element: '反差' })];
  it('只给方向名、主角类别、主元素；带场地字样的方向名不给；人货场原文不进提示词', () => {
    const entries = planningHistoryOf(results);
    expect(entries).toHaveLength(2);
    const block = planningHistoryBlock(entries);
    expect(block).toContain('「一元串串怎么赚钱」主角：出镜人，主元素：成本');
    expect(block).not.toContain('棚子');
    expect(block).not.toContain('夜市摊位');
    expect(block).toContain('只用来避开重复');
    expect(planningHistoryBlock([])).toBe('');
  });
});

describe('组合抽样器', () => {
  const opts = { inventory, n: 8, elements: ['成本', '反差', '人群', '怀旧', '最差', '头牌', '奇葩'], seed: 'req-1' };
  it('同一个 requestId 可复现，不同 requestId 结果不同', () => {
    const a = samplePlanningSeeds(opts).seeds.map(seedLine);
    expect(samplePlanningSeeds(opts).seeds.map(seedLine)).toEqual(a);
    const b = samplePlanningSeeds({ ...opts, seed: 'req-2' }).seeds.map(seedLine);
    expect(b).not.toEqual(a);
  });
  it('覆盖上限：主角类别、主元素都不超过四成，主角至少 3 类', () => {
    for (const seed of ['a', 'b', 'c', 'd', 'e']) {
      const { seeds } = samplePlanningSeeds({ ...opts, seed });
      expect(seeds).toHaveLength(8);
      const count = (xs: string[]) => Math.max(...[...new Set(xs)].map(x => xs.filter(y => y === x).length));
      expect(count(seeds.map(s => s.person.kind))).toBeLessThanOrEqual(Math.ceil(8 * 0.4));
      expect(count(seeds.map(s => s.element))).toBeLessThanOrEqual(Math.ceil(8 * 0.4));
      expect(new Set(seeds.map(s => s.person.kind)).size).toBeGreaterThanOrEqual(3);
      // 待取材的不超过三分之一（向下取整再给 1 的余量：一组种子里人、货、时刻任一待取材都算一组）
      expect(seeds.filter(s => [s.person, s.goods, s.moment].some(x => x?.status === '待取材')).length).toBeLessThanOrEqual(Math.floor(8 / 3) + 1);
    }
  });
  it('同一账号连续生成：带上一次的历史后，主角×货的组合重复明显变少', () => {
    let overlapWith = 0;
    let overlapWithout = 0;
    for (const seed of ['r1', 'r2', 'r3', 'r4', 'r5', 'r6']) {
      const first = samplePlanningSeeds({ ...opts, seed });
      const combos = new Set(first.seeds.map(s => s.person.kind + s.goods.name));
      const history = first.seeds.map(s => ({ role: s.person.kind, element: s.element, line: `${s.person.name}×${s.goods.name}` }));
      const next = samplePlanningSeeds({ ...opts, seed: seed + '-next', history });
      const blind = samplePlanningSeeds({ ...opts, seed: seed + '-next' });
      overlapWith += next.seeds.filter(s => combos.has(s.person.kind + s.goods.name)).length;
      overlapWithout += blind.seeds.filter(s => combos.has(s.person.kind + s.goods.name)).length;
    }
    // 自证非空转：没有历史时确实会重复，带历史后少于它
    expect(overlapWithout).toBeGreaterThan(0);
    expect(overlapWith).toBeLessThan(overlapWithout);
  });
  it('素材太薄：如实报缺口、少出，不编人凑数', () => {
    const thin: PlanningInventory = { people: [{ name: '老板', kind: '出镜人', status: '已确认' }], goods: [{ name: '面条', kind: '主营', status: '已确认' }], places: [], moments: [] };
    const r = samplePlanningSeeds({ ...opts, inventory: thin, n: 10 });
    expect(r.seeds.length).toBeLessThan(10);
    expect(r.shortage).toContain('出镜人这1类');
    expect(r.shortage).toContain('没写目标客人');
    expect(new Set(r.seeds.map(s => s.person.name))).toEqual(new Set(['老板']));
  });
  it('策略卡「试过没成」的素材降权', () => {
    let hits = 0;
    for (const seed of ['w1', 'w2', 'w3', 'w4']) {
      hits += samplePlanningSeeds({ ...opts, seed, weights: { dropped: ['一元串串'] } }).seeds.filter(s => s.goods.name === '一元串串').length;
    }
    expect(hits).toBeLessThanOrEqual(3);
  });
  it('写进提示词：方向有自由位、素材不够时说明出几个；不出现「种子」字样', () => {
    const r = samplePlanningSeeds({ ...opts, n: 4 });
    const block = renderSeedBlock(r, { task: '创作方向', requested: 12, free: 2 });
    expect(block).toContain('方向1：讲谁的事＝');
    expect(block).toContain('由出镜人自己来讲，不去采访');
    expect(block).toContain('方向5到方向6：自由发挥');
    expect(block).toContain('这一批出 6 个方向（用户选了 12 个');
    expect(block).toContain('标「计划中」的只能写成计划或待拍');
    expect(block).not.toContain('种子');
  });
});

describe('素材盘点', () => {
  const profile = {
    persona_facts: { host: '主厨老王', mainProducts: '川味串串、川味烧烤', signature: '一元串串', story: '在成都做了9年川菜，来南乐后在夜市摆摊，熟客张姐每周都来' },
    team_structure: '2-3人小团队', product_category: ['餐饮'], price_range: '人均30-50元',
    target_occupation: '上班族', target_age: '18-24岁、25-35岁', unique_selling_point: '有特色、实在不坑、现熬牛油锅底',
    fan_common_questions: '辣度能调吗；一个人怎么点', target_pain_points: '怕不卫生',
    interview_highlights: '后厨每天现熬红油',
  };
  it('程序直接从档案拆：人、货、场、人群时刻都来自档案原文', () => {
    const inv = extractInventory(profile);
    expect(inv.people.map(p => p.name)).toEqual(expect.arrayContaining(['主厨老王', '店里的员工', '熟客张姐']));
    expect(inv.people.find(p => p.name === '店里的员工')?.status).toBe('待取材');
    expect(inv.goods.map(g => g.name)).toEqual(expect.arrayContaining(['川味串串', '一元串串', '现熬牛油锅底']));
    // 成交理由标签、价格带不是货；年龄段合成一个人群名（2026-11-22 真实档案抽样发现）
    expect(inv.goods.map(g => g.name)).not.toEqual(expect.arrayContaining(['有特色']));
    expect(inv.goods.some(g => /实在不坑|价格带/.test(g.name))).toBe(false);
    expect(inv.people.map(p => p.name)).toContain('18-35岁的上班族');
    expect(inv.places.map(p => p.name)).toEqual(expect.arrayContaining(['夜市', '后厨']));
    expect(inv.moments.map(m => m.name)).toEqual(expect.arrayContaining(['辣度能调吗', '怕不卫生']));
  });
  it('模型补的条目：来源对不上的「已确认」降为待取材，凭空编的丢掉', () => {
    const source = '主厨老王在成都做了9年川菜，熟客张姐每周都来，后厨每天现熬红油';
    const reply = JSON.stringify({
      people: [{ name: '熟客张姐', kind: '熟客', status: '已确认', source: '熟客张姐每周都来' }, { name: '主厨老王', kind: '出镜人', status: '已确认', source: '他是米其林大厨' }, { name: '网红探店博主', kind: '同行', status: '已确认', source: '探店博主来拍过' }],
      goods: [{ name: '现熬红油', kind: '工艺', status: '已确认', source: '后厨每天现熬红油' }],
      places: [], moments: [],
    });
    const inv = parseInventoryReply('好的：' + reply, source)!;
    expect(inv.people.find(p => p.name === '熟客张姐')?.status).toBe('已确认');
    expect(inv.people.find(p => p.name === '主厨老王')?.status).toBe('待取材');
    expect(inv.people.some(p => p.name === '网红探店博主')).toBe(false);
    expect(parseInventoryReply('不是 JSON', source)).toBeNull();
  });
  it('档案相关字段不变，哈希不变；改了就变', () => {
    expect(inventoryHash(profile)).toBe(inventoryHash({ ...profile, profile_name: '改个名' }));
    expect(inventoryHash(profile)).not.toBe(inventoryHash({ ...profile, price_range: '人均60元' }));
  });
});

describe('账号近况', () => {
  const now = Date.parse('2026-11-22T00:00:00Z');
  const u = (kind: AccountUpdate['kind'], content: string, status: AccountUpdate['status'] = '已发生', days = 7): AccountUpdate => ({ id: kind + content, kind, status, content, createdAt: '2026-11-20T00:00:00Z', expiresAt: new Date(now + days * 86_400_000).toISOString() });
  it('录入校验：类别、内容长度、有效期只认 7/14/30 天', () => {
    expect(parseUpdateInput({ kind: '上新', content: '上了酸汤肥牛', ttlDays: 30 }, now)).toMatchObject({ kind: '上新', status: '已发生', expires_at: new Date(now + 30 * 86_400_000).toISOString() });
    expect(parseUpdateInput({ kind: '上新', content: '上了酸汤肥牛', ttlDays: 99 }, now)).toMatchObject({ expires_at: new Date(now + 14 * 86_400_000).toISOString() });
    expect(parseUpdateInput({ kind: '乱写', content: '上了酸汤肥牛' })).toHaveProperty('error');
    expect(parseUpdateInput({ kind: '上新', content: '新' })).toHaveProperty('error');
  });
  it('过期的不再带；分镜只拿拍摄条件和人员；没列的板块不拿', () => {
    const items = [u('上新', '上了酸汤肥牛'), u('拍摄条件', '这周后厨在装修，不能拍后厨'), u('活动', '下周店庆', '计划中'), u('客人反馈', '过期的反馈', '已发生', -1)];
    expect(activeUpdates(items, now)).toHaveLength(3);
    const all = accountUpdatesBlock(items, UPDATE_SCOPE_BY_TASK['创作方向'], now);
    expect(all).toContain('【活动｜计划中】下周店庆');
    expect(all).toContain('「计划中」的只能写成计划');
    expect(all).not.toContain('过期的反馈');
    const shoot = accountUpdatesBlock(items, UPDATE_SCOPE_BY_TASK['分镜脚本'], now);
    expect(shoot).toContain('后厨在装修');
    expect(shoot).not.toContain('酸汤肥牛');
    expect(accountUpdatesBlock(items, UPDATE_SCOPE_BY_TASK['脚本生成'], now)).toBe('');
  });
  it('近况并进盘点：上新进货、计划中保持计划中、拍摄条件单列不进种子', () => {
    const { inventory: inv, notes } = mergeUpdates(inventory, [u('上新', '上了酸汤肥牛'), u('活动', '下周店庆', '计划中'), u('拍摄条件', '后厨在装修')]);
    expect(inv.goods[0]).toMatchObject({ name: '下周店庆', status: '计划中' });
    expect(inv.goods[1]).toMatchObject({ name: '上了酸汤肥牛', status: '近况' });
    expect(notes).toEqual(['拍摄条件（已发生）：后厨在装修']);
  });
  it('表还没建时读近况返回空，不挡生成', async () => {
    const db = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ gt: () => ({ order: () => ({ limit: async () => ({ data: null, error: { message: 'relation "account_updates" does not exist' } }) }) }) }) }) }) }) };
    expect(await loadAccountUpdates(db as never, 'u', 'p')).toEqual([]);
  });
});

describe('提示词占位：服务端换成本批出发点', () => {
  const dir = buildDirectionPrompt({ purposes: ['store'], formats: ['any'], count: 12, depth: 'quick', industry: '社区面馆' });
  const plan = buildContentPlanPrompt({ lastMonth: '1-4', recordedLastMonth: null, count: 30, focus: [], events: '', notes: '', resolved: resolveMix(null, null, ''), industry: '社区面馆', today: new Date(2026, 10, 22) });
  it('两个板块的提示词各有一个占位，并压过系统提示词里的「36 计为先」', () => {
    for (const p of [dir, plan]) {
      expect(p.split(PLANNING_SEED_SLOT)).toHaveLength(2);
      expect(p).toContain('「选题以 36 计为先」不适用于本轮');
    }
  });
  it('内容规划最多 PLAN_CARD_MAX 张卡，一张卡可以担多条', () => {
    const rows = scheduleRowsOf(plan);
    expect(rows.length).toBe(PLAN_CARD_MAX);
    expect(rows.reduce((s, r) => s + r.n, 0)).toBe(30);
  });
  it('有占位就替换，没有占位（旧页面）插在输出格式前面', () => {
    expect(fillPlanningSeedSlot('a\n' + PLANNING_SEED_SLOT + '\nb', 'X')).toBe('a\nX\nb');
    expect(fillPlanningSeedSlot('前面\n## 输出格式\n后面', 'X')).toBe('前面\nX\n\n## 输出格式\n后面');
  });
  it('内容规划：每一行排期配一组素材，编号和目的对上', () => {
    const out = buildPlanningSeeds({ taskType: '内容规划', query: plan, requestId: 'r', inventory, updates: [], history: [], industryKeys: [] });
    const rows = scheduleRowsOf(plan);
    for (const r of rows) expect(out.block).toContain(`- 方向${r.slot}（${r.role}）：讲谁的事＝`);
    expect(out.info.spareSeeds.length).toBe(4);
    expect(out.info.seeds).toHaveLength(rows.length);
  });
  it('没有盘点时给兜底说明，不给通用清单', () => {
    const out = buildPlanningSeeds({ taskType: '创作方向', query: dir, count: 12, requestId: 'r', inventory: null, updates: [], history: [], industryKeys: [] });
    expect(out.block).toContain('先从上面的档案和账号近况里列出这个账号真实有的人');
    expect(out.block).not.toMatch(/熟客|供货方|隔壁商户/);
  });
  it('发散规则不再写死通用主角、货场清单', () => {
    expect(PLANNING_DIVERGENCE_RULE).not.toMatch(/隔壁商户|打烊后|第一次来的顾客、供货方/);
    expect(PLANNING_DIVERGENCE_RULE).toContain('只用档案、账号近况和【本批组合种子】里有的');
  });
});

describe('只定点修，不整份重写', () => {
  it('逐卡核对结构和元素栏，返回第几张有问题', () => {
    const text = card(1, { pgp: '主厨老王 × 一元串串 × 夜市摊位' }) + card(2, { pgp: '学徒小李 × 红油 × 后厨', type: '36计·第1计 反向操作' }) + card(3, { pgp: '熟客 × 烧烤 × 小桌', element: '专业强' });
    expect(planCardRouteIssues(text, false).map(i => i.index)).toEqual([1, 2]);
  });
  it('内容规划：视频目的、本月条数和排期表对不上的卡被挑出来', () => {
    const rows = scheduleRowsOf('方向1　流量型　2条\n方向2　人设型　1条');
    const text = card(1, { pgp: '老王 × 串串 × 夜市', count: 2 }) + card(2, { pgp: '小李 × 红油 × 后厨', role: '流量型', count: 1 });
    expect(scheduleIssues(text, rows).map(i => i.index)).toEqual([1]);
  });
  it('补写提示词带上给这张卡的新素材', () => {
    const text = card(1, { pgp: '主厨老王 × 一元串串 × 夜市摊位' }) + card(2, { pgp: '主厨老王 × 一元串串 × 夜市的摊位' });
    const repair = planningCardRepair(text, [{ index: 1, reason: '和方向1几乎一样' }], new Map([[1, '主角＝学徒小李；货＝手工红油；主元素＝反差']]))!;
    expect(repair.prompt).toContain('可以改用这组还没用过的素材');
    expect(repair.prompt).toContain('学徒小李');
  });
  it('内容规划漏了排期行：只补漏的那几张，插在四周节奏前面，已有卡一字不动', () => {
    const head = '# 2026年11月内容规划\n\n## 🧭 内容方向\n\n';
    const one = card(1, { pgp: '老王 × 串串 × 夜市', count: 2 });
    const tail = '## 🗓 四周节奏\n| 周 | 发几条 |\n';
    const fix = planMissingRowsRepair(head + one + tail, [{ slot: 2, role: '人设型', n: 1 }], '档案');
    expect(fix.prompt).toContain('方向2　人设型　1条');
    const added = card(2, { pgp: '小李 × 红油 × 后厨', role: '人设型', count: 1 }).trim();
    const out = fix.apply('补写如下：\n' + added);
    expect(out.startsWith(head + one.trimEnd())).toBe(true);
    expect(out.indexOf('### 方向2')).toBeLessThan(out.indexOf('## 🗓 四周节奏'));
    expect(fix.apply('没有卡')).toBe(head + one + tail);
  });
  it('四大脚本新链的核对分支里没有整份重写（monthlyRepairPlan、校正刚才的完整方案）', () => {
    const src = fs.readFileSync('lib/generation-processing.ts', 'utf8');
    const four = src.slice(src.indexOf('      if (fourOnly) {'), src.indexOf('      // 以下是没有四大脚本策略的旧记录'));
    expect(four.length).toBeGreaterThan(500);
    expect(four).not.toContain('monthlyRepairPlan');
    expect(four).not.toContain('校正刚才的完整方案');
    expect(four).toContain('planningCardRepair(current, issues, seeds)');
  });
});

describe('会话和上下文', () => {
  it('方向、规划不续接旧会话，并带上近期已出', () => {
    const src = fs.readFileSync('app/api/dify/stream/route.ts', 'utf8');
    expect(src).toMatch(/const existingConversationId = planningTask \? null :/);
    expect(src).toContain('planningHistoryBlock(planningHistory)');
    expect(src).toContain('fillPlanningSeedSlot(query');
  });
  it('方向板块不再重复切档案（页面另传整份摘要），只切禁忌', () => {
    expect(manifestOf('direction')?.profile).toEqual(['restrictions']);
  });
  it('行业建议、诊断在方向板块降成参考口吻，选题板块不变', () => {
    const advice = '## 🩺 行业建议\n⚠️ 以上是这个账号当前阶段的打法：选题、脚本、方向、起号照它执行。它是建议';
    expect(referenceTone('direction', advice)).not.toContain('照它执行');
    expect(referenceTone('direction', advice)).toContain('以上是参考');
    expect(referenceTone('topic', advice)).toBe(advice);
    expect(referenceTone('direction', '')).toBe('');
  });
});
