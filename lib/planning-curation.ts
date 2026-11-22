/**
 * 素材库：编导对素材盘点的增、删、改和「不要用」（2026-11-22 产品方同意把盘点做成编导可见、可改）。
 *
 * 盘点（lib/planning-inventory）是程序 + 一次模型从档案里拆出来的，档案改了就整份重做；
 * 编导的改动不写进盘点本身，单独存一份「改动」（planning_inventories.curation 列），每次用的时候叠上去：
 *   - added：编导加的、改过的条目，状态都是「编导确认」，抽样时当已确认用；重新盘点不会动它们；
 *   - hidden：编导删掉的、改掉的原盘点条目（按 分组|名字 记），重新盘点又拆出来也不再出现；
 *   - blocked：标了「不要用」的条目（盘点的、编导加的、近况的都行），面板里照样列出来，但不进抽样。
 * 纯函数，不读库、不调模型；页面和服务端共用。
 */
import { mergeUpdates } from './planning-inventory';
import { ROLE_KINDS, roleKindOf } from './planning-roles';
import type { AccountUpdate } from './account-updates';
import type { PlanningInventory, SeedItem, SeedStatus } from './planning-matrix';

export const INVENTORY_GROUPS = [
  { key: 'people', label: '人', hint: '能出镜、能拍到的人：出镜人、员工、熟客、供货方……' },
  { key: 'goods', label: '货', hint: '在卖的商品、服务、招牌、价格带' },
  { key: 'places', label: '场', hint: '真实经营、服务发生的地方' },
  { key: 'moments', label: '人群时刻', hint: '哪类客人在什么时候、带着什么顾虑或需求' },
] as const;
export type InventoryGroup = typeof INVENTORY_GROUPS[number]['key'];
const GROUP_KEYS = INVENTORY_GROUPS.map(g => g.key) as readonly string[];

export const CURATION_NAME_MAX = 30;
export const CURATION_KIND_MAX = 8;
/** 编导加的条目总数上限；隐藏、不要用的键上限 */
export const CURATION_ADDED_MAX = 60;
export const CURATION_KEYS_MAX = 120;

export interface CuratedItem {
  group: InventoryGroup;
  name: string;
  kind: string;
  /** 改的是哪一条原盘点条目（分组|名字）；新加的没有 */
  replaces?: string;
  at: string;
}

export interface InventoryCuration {
  added: CuratedItem[];
  hidden: string[];
  blocked: string[];
}

export const EMPTY_CURATION: InventoryCuration = { added: [], hidden: [], blocked: [] };

const squash = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '');

/** 条目的键：分组 + 去掉标点的名字（同一个名字换个标点算同一条） */
export function itemKey(group: InventoryGroup, name: string): string {
  return group + '|' + squash(name);
}

const isGroup = (v: unknown): v is InventoryGroup => typeof v === 'string' && GROUP_KEYS.includes(v);
const keyList = (v: unknown): string[] => [...new Set((Array.isArray(v) ? v : []).filter((k): k is string => typeof k === 'string' && /^(people|goods|places|moments)\|.+/u.test(k)))].slice(0, CURATION_KEYS_MAX);

/** 库里的 curation 列 → 改动；没有列、格式不对都当没改过 */
export function readCuration(v: unknown): InventoryCuration {
  if (!v || typeof v !== 'object') return { added: [], hidden: [], blocked: [] };
  const o = v as Record<string, unknown>;
  const added = (Array.isArray(o.added) ? o.added : []).flatMap((x): CuratedItem[] => {
    const r = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    const name = typeof r.name === 'string' ? r.name.trim().slice(0, CURATION_NAME_MAX) : '';
    if (!isGroup(r.group) || squash(name).length < 1) return [];
    return [{
      group: r.group, name,
      kind: typeof r.kind === 'string' && r.kind.trim() ? r.kind.trim().slice(0, CURATION_KIND_MAX) : defaultKind(r.group, name),
      ...(typeof r.replaces === 'string' && r.replaces ? { replaces: r.replaces } : {}),
      at: typeof r.at === 'string' ? r.at : '',
    }];
  }).slice(0, CURATION_ADDED_MAX);
  return { added, hidden: keyList(o.hidden), blocked: keyList(o.blocked) };
}

/** 编导没选类别时：人按名字归类（认不出算「其他」，不让一个长名字自成一类），其他分组记「编导补充」 */
export function defaultKind(group: InventoryGroup, name: string): string {
  if (group !== 'people') return '编导补充';
  const kind = roleKindOf(name);
  return (ROLE_KINDS as readonly string[]).includes(kind) ? kind : '其他';
}

const toSeed = (c: CuratedItem): SeedItem => ({ name: c.name, kind: c.kind, status: '编导确认' });

/**
 * 叠上编导的改动，得到抽样用的盘点：去掉删了的、改掉的和不要用的，加上编导确认的（放最前）。
 * 盘点里已经有同名条目的，以编导那条为准。
 */
export function applyCuration(inv: PlanningInventory, cur: InventoryCuration | null | undefined): PlanningInventory {
  if (!cur || (!cur.added.length && !cur.hidden.length && !cur.blocked.length)) return inv;
  const hidden = new Set(cur.hidden);
  const blocked = new Set(cur.blocked);
  const out = { people: [], goods: [], places: [], moments: [] } as PlanningInventory;
  for (const g of GROUP_KEYS as InventoryGroup[]) {
    const mine = cur.added.filter(c => c.group === g);
    const mineKeys = new Set(mine.map(c => itemKey(g, c.name)));
    out[g] = [
      ...mine.filter(c => !blocked.has(itemKey(g, c.name))).map(toSeed),
      ...inv[g].filter(x => {
        const k = itemKey(g, x.name);
        return !mineKeys.has(k) && !blocked.has(k) && (!hidden.has(k) || x.status === '近况' || x.status === '计划中');
      }),
    ];
  }
  return out;
}

export type ItemOrigin = 'auto' | 'director' | 'update';

export interface LibraryItem {
  key: string;
  group: InventoryGroup;
  name: string;
  kind: string;
  status: SeedStatus;
  origin: ItemOrigin;
  blocked: boolean;
}

/** 面板上列的样子：盘点 + 近况 + 编导的，按分组排；删掉的不列，不要用的照列 */
export function libraryView(base: PlanningInventory, updates: AccountUpdate[], cur: InventoryCuration): Record<InventoryGroup, LibraryItem[]> {
  const merged = mergeUpdates(base, updates).inventory;
  const hidden = new Set(cur.hidden);
  const blocked = new Set(cur.blocked);
  const out = { people: [], goods: [], places: [], moments: [] } as Record<InventoryGroup, LibraryItem[]>;
  for (const g of GROUP_KEYS as InventoryGroup[]) {
    const seen = new Set<string>();
    const add = (x: SeedItem, origin: ItemOrigin) => {
      const key = itemKey(g, x.name);
      if (seen.has(key)) return;
      seen.add(key);
      out[g].push({ key, group: g, name: x.name, kind: x.kind, status: x.status, origin, blocked: blocked.has(key) });
    };
    for (const c of cur.added.filter(c => c.group === g)) add(toSeed(c), 'director');
    for (const x of merged[g]) {
      const fromUpdate = x.status === '近况' || x.status === '计划中';
      if (!fromUpdate && hidden.has(itemKey(g, x.name))) continue;
      add(x, fromUpdate ? 'update' : 'auto');
    }
  }
  return out;
}

export type CurationOp =
  | { op: 'add'; group: InventoryGroup; name: string; kind?: string }
  | { op: 'edit'; key: string; name: string; kind?: string }
  | { op: 'delete'; key: string }
  | { op: 'block'; key: string; blocked: boolean }
  | { op: 'restore' };

/** 页面提交的一次操作 → 校验过的操作；不合格返回错误说明 */
export function parseCurationOp(body: unknown): CurationOp | { error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const name = typeof b.name === 'string' ? b.name.trim() : '';
  const kind = typeof b.kind === 'string' && b.kind.trim() ? b.kind.trim().slice(0, CURATION_KIND_MAX) : undefined;
  const key = typeof b.key === 'string' ? b.key : '';
  const checkName = () => squash(name).length < 2 ? '至少写两个字' : name.length > CURATION_NAME_MAX ? `一条最多 ${CURATION_NAME_MAX} 字` : '';
  switch (b.op) {
    case 'add': {
      if (!isGroup(b.group)) return { error: '请选人、货、场或人群时刻' };
      const err = checkName();
      return err ? { error: err } : { op: 'add', group: b.group, name, kind };
    }
    case 'edit': {
      const err = checkName();
      return err ? { error: err } : key ? { op: 'edit', key, name, kind } : { error: '没有找到这一条' };
    }
    case 'delete': return key ? { op: 'delete', key } : { error: '没有找到这一条' };
    case 'block': return key ? { op: 'block', key, blocked: b.blocked !== false } : { error: '没有找到这一条' };
    case 'restore': return { op: 'restore' };
    default: return { error: '不认识的操作' };
  }
}

const groupOf = (key: string) => key.split('|')[0] as InventoryGroup;
const replacedKeys = (cur: InventoryCuration) => new Set(cur.added.flatMap(c => (c.replaces ? [c.replaces] : [])));

/** 编导删掉的条数（不算改名时隐藏的原名），面板上给「恢复」用 */
export function deletedCount(cur: InventoryCuration): number {
  const replaced = replacedKeys(cur);
  return cur.hidden.filter(k => !replaced.has(k)).length;
}
const without = (list: string[], key: string) => list.filter(k => k !== key);
const withKey = (list: string[], key: string) => (list.includes(key) ? list : [...list, key]).slice(-CURATION_KEYS_MAX);

/**
 * 把一次操作叠到改动上。view 是当前面板列的条目（用来确认 key 存在、分清来源）。
 * 近况的条目只能标「不要用」，改和删去「账号近况」里做。
 */
export function applyCurationOp(cur: InventoryCuration, op: CurationOp, view: Record<InventoryGroup, LibraryItem[]>, now = new Date().toISOString()): InventoryCuration | { error: string } {
  const next: InventoryCuration = { added: [...cur.added], hidden: [...cur.hidden], blocked: [...cur.blocked] };
  // 恢复删掉的：改过的条目的原名仍隐藏，不然改前、改后两条同时出现
  if (op.op === 'restore') return { ...next, hidden: next.hidden.filter(k => replacedKeys(next).has(k)) };
  if (op.op === 'add') {
    const key = itemKey(op.group, op.name);
    const existing = view[op.group].find(x => x.key === key);
    if (existing && existing.origin !== 'auto') return { error: '素材库里已经有这一条了' };
    if (next.added.length >= CURATION_ADDED_MAX) return { error: `自己加的最多 ${CURATION_ADDED_MAX} 条，先删掉用不上的` };
    // 和盘点里的同名：等于确认了那一条，记成编导确认
    next.added.push({ group: op.group, name: op.name, kind: op.kind ?? existing?.kind ?? defaultKind(op.group, op.name), at: now });
    next.hidden = without(next.hidden, key);
    return next;
  }
  const group = groupOf(op.key);
  const item = isGroup(group) ? view[group].find(x => x.key === op.key) : undefined;
  if (!item) return { error: '没有找到这一条，刷新一下再试' };
  if (op.op === 'block') {
    next.blocked = op.blocked ? withKey(next.blocked, op.key) : without(next.blocked, op.key);
    return next;
  }
  if (item.origin === 'update') return { error: '这一条来自账号近况，要改或删请到「账号近况」里操作' };
  if (op.op === 'delete') {
    // 删了就是不要了：编导的条目去掉，同名的盘点条目也隐藏（不然重新盘点又冒出来）；改前的那条本来就隐藏着
    if (item.origin === 'director') next.added = next.added.filter(c => itemKey(c.group, c.name) !== op.key);
    next.hidden = withKey(next.hidden, op.key);
    next.blocked = without(next.blocked, op.key);
    return next;
  }
  // edit
  const newKey = itemKey(group, op.name);
  if (newKey !== op.key && view[group].some(x => x.key === newKey && x.origin !== 'auto')) return { error: '素材库里已经有同名的一条了' };
  const kind = op.kind ?? item.kind;
  if (item.origin === 'director') {
    next.added = next.added.map(c => itemKey(c.group, c.name) === op.key ? { ...c, name: op.name, kind, at: now } : c);
  } else {
    if (next.added.length >= CURATION_ADDED_MAX) return { error: `自己加的最多 ${CURATION_ADDED_MAX} 条，先删掉用不上的` };
    next.added.push({ group, name: op.name, kind, replaces: op.key, at: now });
  }
  // 改了名字：原来的名字隐藏（重新盘点拆出同名的也不再列），「不要用」跟着条目走
  if (newKey !== op.key) {
    next.hidden = withKey(without(next.hidden, newKey), op.key);
    if (next.blocked.includes(op.key)) next.blocked = withKey(without(next.blocked, op.key), newKey);
  }
  return next;
}
