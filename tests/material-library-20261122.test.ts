// 2026-11-22 素材库：编导能看、能改素材盘点。
// 守住三件事：编导确认的条目在重新盘点后保留；标了不要用的不进种子；接口只能读写自己的档案。
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyCuration, applyCurationOp, deletedCount, itemKey, libraryView, parseCurationOp, readCuration, EMPTY_CURATION, type CurationOp, type InventoryCuration } from '@/lib/planning-curation';
import { samplePlanningSeeds, seedLine, type PlanningInventory } from '@/lib/planning-matrix';
import { buildPlanningSeeds, libraryGaps, loadLibraryBase, loadOrBuildInventory } from '@/lib/planning-seed-server';
import { inventoryHash } from '@/lib/planning-inventory';
import type { AccountUpdate } from '@/lib/account-updates';

type Row = Record<string, unknown>;

/** 假的 supabase：按 eq 过滤；upsert 和 PostgREST 一样只改写带上的列 */
function fakeDb(tables: Record<string, Row[]>, writes: { table: string; op: string; payload: Row; filters: [string, unknown][] }[] = [], fail = false) {
  return {
    from(table: string) {
      const filters: [string, unknown][] = [];
      let mode: 'select' | 'update' = 'select';
      let payload: Row = {};
      const list = () => (tables[table] ??= []);
      const rows = () => list().filter(r => filters.every(([k, v]) => r[k] === v));
      const run = async () => {
        if (fail) return { data: null, error: { message: `relation "${table}" does not exist` } };
        if (mode === 'update') {
          writes.push({ table, op: 'update', payload, filters: [...filters] });
          rows().forEach(r => Object.assign(r, payload));
          return { data: null, error: null };
        }
        return { data: rows(), error: null };
      };
      const b: Record<string, unknown> = {
        select: () => b,
        eq: (k: string, v: unknown) => { filters.push([k, v]); return b; },
        gt: () => b,
        order: () => b,
        limit: () => run(),
        maybeSingle: async () => { const r = await run(); return { data: (r.data as Row[] | null)?.[0] ?? null, error: r.error }; },
        update: (p: Row) => { mode = 'update'; payload = p; return b; },
        insert: async (p: Row) => {
          if (fail) return { error: { message: 'relation does not exist' } };
          writes.push({ table, op: 'insert', payload: p, filters: [] });
          list().push({ curation: {}, ...p });
          return { error: null };
        },
        upsert: async (p: Row) => {
          if (fail) throw new Error('relation does not exist');
          writes.push({ table, op: 'upsert', payload: p, filters: [] });
          const existing = list().find(r => r.profile_id === p.profile_id);
          if (existing) Object.assign(existing, p); else list().push({ curation: {}, ...p });
          return { error: null };
        },
        then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => run().then(res, rej),
      };
      return b;
    },
  };
}

const inventory: PlanningInventory = {
  people: [
    { name: '主厨老王', kind: '出镜人', status: '已确认' },
    { name: '学徒小李', kind: '员工', status: '已确认' },
    { name: '每周来三次的熟客', kind: '熟客', status: '待取材' },
    { name: '下班顺路的上班族', kind: '顾客', status: '已确认' },
  ],
  goods: [
    { name: '一元串串', kind: '招牌', status: '已确认' },
    { name: '川味烧烤', kind: '主营', status: '已确认' },
    { name: '手工红油', kind: '工艺', status: '已确认' },
  ],
  places: [{ name: '夜市摊位', kind: '场景', status: '已确认' }, { name: '后厨', kind: '场景', status: '已确认' }],
  moments: [
    { name: '辣度能不能调', kind: '客人常问', status: '已确认' },
    { name: '怕不卫生', kind: '客人担心', status: '已确认' },
  ],
};

const update = (kind: AccountUpdate['kind'], content: string, status: AccountUpdate['status'] = '已发生'): AccountUpdate =>
  ({ id: content, kind, status, content, createdAt: '2026-11-20T00:00:00Z', expiresAt: '2026-12-20T00:00:00Z' });

/** 依次套一串操作；每步都按当前面板的样子校验 */
function curate(base: PlanningInventory, ops: CurationOp[], updates: AccountUpdate[] = []): InventoryCuration {
  let cur: InventoryCuration = EMPTY_CURATION;
  for (const op of ops) {
    const next = applyCurationOp(cur, op, libraryView(base, updates, cur), '2026-11-22T00:00:00Z');
    if ('error' in next) throw new Error(next.error);
    cur = next;
  }
  return cur;
}

const names = (inv: PlanningInventory) => Object.values(inv).flat().map(x => x.name);

describe('编导确认的条目在重新盘点后保留', () => {
  const cur = curate(inventory, [
    { op: 'add', group: 'people', name: '送羊肉的供货商老张' },
    { op: 'edit', key: itemKey('goods', '川味烧烤'), name: '炭火川味烧烤' },
    { op: 'delete', key: itemKey('places', '后厨') },
    { op: 'block', key: itemKey('moments', '怕不卫生'), blocked: true },
  ]);

  it('加的、改的记为编导确认；删的、改前的不再出现；不要用的不进抽样用的盘点', () => {
    const inv = applyCuration(inventory, cur);
    expect(inv.people[0]).toEqual({ name: '送羊肉的供货商老张', kind: '供货方', status: '编导确认' });
    expect(inv.goods).toContainEqual({ name: '炭火川味烧烤', kind: '主营', status: '编导确认' });
    expect(names(inv)).not.toContain('川味烧烤');
    expect(names(inv)).not.toContain('后厨');
    expect(names(inv)).not.toContain('怕不卫生');
  });

  it('档案改了、盘点整份重做（原条目又拆出来、有的消失、多了新的），编导的改动照样生效', () => {
    const rebuilt: PlanningInventory = {
      people: [{ name: '主厨老王', kind: '出镜人', status: '已确认' }, { name: '新来的服务员', kind: '员工', status: '待取材' }],
      goods: [{ name: '川味烧烤', kind: '主营', status: '已确认' }, { name: '酸梅汤', kind: '主营', status: '已确认' }],
      places: [{ name: '后厨', kind: '场景', status: '已确认' }, { name: '门店', kind: '场景', status: '已确认' }],
      moments: [{ name: '怕不卫生', kind: '客人担心', status: '已确认' }],
    };
    const inv = applyCuration(rebuilt, cur);
    expect(inv.people.map(p => p.name)).toEqual(['送羊肉的供货商老张', '主厨老王', '新来的服务员']);
    expect(inv.goods.map(g => g.name)).toEqual(['炭火川味烧烤', '酸梅汤']);
    expect(inv.places.map(p => p.name)).toEqual(['门店']);
    expect(inv.moments).toEqual([]);
    // 面板上：不要用的照列、带标记；删掉的不列
    const view = libraryView(rebuilt, [], cur);
    expect(view.moments).toEqual([expect.objectContaining({ name: '怕不卫生', blocked: true, origin: 'auto' })]);
    expect(view.places.map(p => p.name)).toEqual(['门店']);
    expect(view.goods[0]).toMatchObject({ name: '炭火川味烧烤', status: '编导确认', origin: 'director' });
  });

  it('重新盘点只写 profile_hash、inventory，库里的编导改动原样留着', async () => {
    const tables: Record<string, Row[]> = { planning_inventories: [{ profile_id: 'p1', user_id: 'u1', profile_hash: 'old', inventory, curation: cur }] };
    const writes: { table: string; op: string; payload: Row; filters: [string, unknown][] }[] = [];
    const profile = { product_category: '烧烤', persona_facts: { host: '主厨老王' }, fan_common_questions: '辣度能不能调' };
    const out = await loadOrBuildInventory(fakeDb(tables, writes) as never, 'u1', 'p1', profile, async () => null);
    expect(out.built).toBe(true);
    expect(out.curation).toEqual(readCuration(cur));
    const upsert = writes.find(w => w.op === 'upsert')!;
    expect(upsert.payload).not.toHaveProperty('curation');
    expect(tables.planning_inventories[0].profile_hash).toBe(inventoryHash(profile));
    expect(tables.planning_inventories[0].curation).toEqual(cur);
    // 第二次：缓存命中，改动照样带出来
    const again = await loadOrBuildInventory(fakeDb(tables, writes) as never, 'u1', 'p1', profile, async () => { throw new Error('不该再调模型'); });
    expect(again.built).toBe(false);
    expect(again.curation.added.map(a => a.name)).toEqual(['送羊肉的供货商老张', '炭火川味烧烤']);
  });

  it('恢复删掉的：改名前的原条目仍然隐藏，不会改前改后两条同时出现', () => {
    expect(deletedCount(cur)).toBe(1);
    const restored = applyCurationOp(cur, { op: 'restore' }, libraryView(inventory, [], cur));
    if ('error' in restored) throw new Error(restored.error);
    const inv = applyCuration(inventory, restored);
    expect(names(inv)).toContain('后厨');
    expect(names(inv)).not.toContain('川味烧烤');
    expect(deletedCount(restored)).toBe(0);
  });

  it('编导确认在种子里和已确认一样，不带状态后缀', () => {
    const seed = { slot: 1, person: { name: '送羊肉的供货商老张', kind: '供货方', status: '编导确认' as const }, goods: inventory.goods[0], element: '成本' };
    expect(seedLine(seed)).toContain('讲谁的事＝送羊肉的供货商老张（供货方）');
    expect(seedLine(seed)).not.toContain('编导确认');
  });
});

describe('标了不要用的不进种子', () => {
  const updates = [update('上新', '上了酸汤肥牛'), update('客人反馈', '最近好多人问能不能外卖')];
  const cur = curate(inventory, [
    { op: 'block', key: itemKey('goods', '一元串串'), blocked: true },
    { op: 'block', key: itemKey('people', '主厨老王'), blocked: true },
    { op: 'block', key: itemKey('goods', '上了酸汤肥牛'), blocked: true },
  ], updates);

  it('盘点的、近况的都能标；换很多个请求种子都抽不到', () => {
    for (let i = 0; i < 40; i++) {
      const out = buildPlanningSeeds({ taskType: '创作方向', query: '', count: 12, requestId: 'r' + i, inventory, curation: cur, updates, history: [], industryKeys: [] });
      expect(out.info.seeds.length).toBeGreaterThan(0);
      const text = out.block + out.info.spareSeeds.join('\n');
      expect(text).not.toContain('一元串串');
      expect(text).not.toContain('主厨老王');
      expect(text).not.toContain('上了酸汤肥牛');
    }
  });

  it('取消不要用后又能抽到', () => {
    const back = applyCurationOp(cur, { op: 'block', key: itemKey('goods', '一元串串'), blocked: false }, libraryView(inventory, updates, cur));
    if ('error' in back) throw new Error(back.error);
    const seen = Array.from({ length: 30 }, (_, i) => buildPlanningSeeds({ taskType: '创作方向', query: '', count: 12, requestId: 'b' + i, inventory, curation: back, updates, history: [], industryKeys: [] }).block).join('\n');
    expect(seen).toContain('一元串串');
  });

  it('近况的条目只能标不要用，改和删要去账号近况', () => {
    const view = libraryView(inventory, updates, EMPTY_CURATION);
    const key = itemKey('goods', '上了酸汤肥牛');
    expect(view.goods.find(x => x.key === key)).toMatchObject({ origin: 'update', status: '近况' });
    expect(applyCurationOp(EMPTY_CURATION, { op: 'edit', key, name: '酸汤肥牛' }, view)).toHaveProperty('error');
    expect(applyCurationOp(EMPTY_CURATION, { op: 'delete', key }, view)).toHaveProperty('error');
  });
});

describe('素材缺口在面板里直接显示', () => {
  it('只有一类人、一样货：列出缺什么和补上能多出什么；加上以后缺口消失', () => {
    const thin: PlanningInventory = { people: [{ name: '老板', kind: '出镜人', status: '已确认' }], goods: [{ name: '面条', kind: '主营', status: '已确认' }], places: [], moments: [] };
    const gaps = libraryGaps(thin);
    expect(gaps.map(g => g.group)).toEqual(['people', 'goods', 'places', 'moments', 'total']);
    expect(gaps.find(g => g.group === 'people')).toMatchObject({ need: expect.stringContaining('出镜人这1类'), gain: expect.stringContaining('能多出不同主角的方向') });
    const cur = curate(thin, [
      { op: 'add', group: 'people', name: '帮忙收银的老板娘', kind: '家人' },
      { op: 'add', group: 'people', name: '学徒小李' },
      { op: 'add', group: 'goods', name: '牛肉面' },
      { op: 'add', group: 'goods', name: '卤蛋' },
      { op: 'add', group: 'places', name: '后厨' },
      { op: 'add', group: 'moments', name: '中午赶时间的上班族' },
    ]);
    expect(libraryGaps(applyCuration(thin, cur)).filter(g => g.group !== 'total')).toEqual([]);
  });

  it('提示词里的缺口说明和面板同一个出处', () => {
    const thin: PlanningInventory = { people: [{ name: '老板', kind: '出镜人', status: '已确认' }], goods: [{ name: '面条', kind: '主营', status: '已确认' }], places: [], moments: [] };
    const r = samplePlanningSeeds({ inventory: thin, n: 10, elements: [], seed: 's' });
    for (const g of r.gaps) expect(r.shortage).toContain(g.need);
  });
});

describe('操作校验', () => {
  it('名字太短、分组不对、同名重复都拦下', () => {
    expect(parseCurationOp({ op: 'add', group: 'people', name: '王' })).toHaveProperty('error');
    expect(parseCurationOp({ op: 'add', group: 'others', name: '王师傅' })).toHaveProperty('error');
    expect(parseCurationOp({ op: 'drop' })).toHaveProperty('error');
    const cur = curate(inventory, [{ op: 'add', group: 'goods', name: '酸梅汤' }]);
    expect(applyCurationOp(cur, { op: 'add', group: 'goods', name: '酸梅汤！' }, libraryView(inventory, [], cur))).toHaveProperty('error');
    expect(applyCurationOp(cur, { op: 'delete', key: 'goods|不存在' }, libraryView(inventory, [], cur))).toHaveProperty('error');
  });
  it('库里的改动格式坏了当没改过', () => {
    expect(readCuration(null)).toEqual(EMPTY_CURATION);
    expect(readCuration({ added: [{ group: 'x', name: 'y' }, 'z'], hidden: [1, 'bad'], blocked: ['goods|好'] })).toEqual({ added: [], hidden: [], blocked: ['goods|好'] });
  });
});

describe('表没建、读失败时不挡生成', () => {
  const profile = { product_category: '烧烤', persona_facts: { host: '主厨老王' } };
  it('盘点照常现做，没有编导改动', async () => {
    const out = await loadOrBuildInventory(fakeDb({}, [], true) as never, 'u1', 'p1', profile, async () => null);
    expect(out.built).toBe(true);
    expect(out.inventory.people.map(p => p.name)).toContain('主厨老王');
    expect(out.curation).toEqual(EMPTY_CURATION);
  });
  it('面板给程序拆的一版', async () => {
    const lib = await loadLibraryBase(fakeDb({}, [], true) as never, 'u1', 'p1', profile);
    expect(lib).toMatchObject({ fresh: false, exists: false });
    expect(lib.base.people.map(p => p.name)).toContain('主厨老王');
  });
  it('curation 列没建（行里没有这个字段）时面板只读', async () => {
    const lib = await loadLibraryBase(fakeDb({ planning_inventories: [{ profile_id: 'p1', user_id: 'u1', profile_hash: 'x', inventory }] }) as never, 'u1', 'p1', profile);
    expect(lib.curationReady).toBe(false);
  });
});

// ---- 接口：只能读写自己的档案 ----
const P_MINE = '11111111-1111-4111-8111-111111111111';
const P_OTHER = '22222222-2222-4222-8222-222222222222';
const state: { tables: Record<string, Row[]>; writes: { table: string; op: string; payload: Row; filters: [string, unknown][] }[] } = { tables: {}, writes: [] };

vi.mock('@/lib/api-guard', () => ({ requireUser: async () => ({ ok: true, userId: 'user-1' }) }));
vi.mock('@/lib/admin-auth', () => ({ getServiceSupabase: () => fakeDb(state.tables, state.writes) }));

const { GET, POST } = await import('@/app/api/planning-inventory/route');
const get = (profileId: string) => GET(new Request(`https://example.test/api/planning-inventory?profileId=${profileId}`));
const post = (body: Row) => POST(new Request('https://example.test/api/planning-inventory', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));

describe('素材库接口只能读写自己的档案', () => {
  beforeEach(() => {
    state.writes = [];
    state.tables = {
      user_profiles: [
        { id: P_MINE, user_id: 'user-1', product_category: '烧烤', persona_facts: { host: '主厨老王' } },
        { id: P_OTHER, user_id: 'user-2', product_category: '火锅', persona_facts: { host: '别人家老板' } },
      ],
      planning_inventories: [{ profile_id: P_OTHER, user_id: 'user-2', profile_hash: 'x', inventory, curation: {} }],
      account_updates: [],
    };
  });

  it('别人的档案：读、写都是 404，库里没有任何写入', async () => {
    expect((await get(P_OTHER)).status).toBe(404);
    expect((await post({ profileId: P_OTHER, op: 'add', group: 'goods', name: '偷偷加的货' })).status).toBe(404);
    expect((await post({ profileId: P_OTHER, op: 'block', key: itemKey('goods', '一元串串') })).status).toBe(404);
    expect((await get('not-a-uuid')).status).toBe(404);
    expect(state.writes).toEqual([]);
    expect(state.tables.planning_inventories[0].curation).toEqual({});
  });

  it('自己的档案：能读能加，写进去的行属于自己，别人的行不动', async () => {
    const res = await get(P_MINE);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.groups.people.map((p: { name: string }) => p.name)).toContain('主厨老王');
    expect(body.editable).toBe(true);
    expect(body.gaps.length).toBeGreaterThan(0);

    const added = await post({ profileId: P_MINE, op: 'add', group: 'goods', name: '炭火烤羊排' });
    expect(added.status).toBe(200);
    expect((await added.json()).groups.goods[0]).toMatchObject({ name: '炭火烤羊排', status: '编导确认' });
    const mine = state.tables.planning_inventories.find(r => r.profile_id === P_MINE)!;
    expect(mine.user_id).toBe('user-1');
    expect(mine.profile_hash).toBe('');
    // 第二次是 update，带着自己的 user_id 过滤
    expect((await post({ profileId: P_MINE, op: 'block', key: itemKey('goods', '炭火烤羊排') })).status).toBe(200);
    expect(state.writes.find(w => w.op === 'update')!.filters).toEqual(expect.arrayContaining([['profile_id', P_MINE], ['user_id', 'user-1']]));
    expect(state.tables.planning_inventories.find(r => r.profile_id === P_OTHER)!.curation).toEqual({});
  });
});
