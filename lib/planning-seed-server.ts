/**
 * 服务端把「素材盘点 + 账号近况 + 近期已出 + 策略卡倾向」变成本批组合种子，填进提示词占位（2026-11-22）。
 * 任何一步失败都退回兜底说明（PLANNING_SEED_FALLBACK），不挡生成。
 * 开关：环境变量 PLANNING_SEED_ENABLED=0 关掉种子（退回「只靠提示词轮换」的做法），默认开。
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AccountUpdate } from './account-updates';
import { extractInventory, inventoryHash, inventoryPrompt, inventorySource, mergeInventories, mergeUpdates, parseInventoryReply, readInventory, INVENTORY_VERSION } from './planning-inventory';
import { renderSeedBlock, samplePlanningSeeds, seedLine, seedSignature, type PlanningInventory } from './planning-matrix';
import { PLANNING_SEED_FALLBACK } from './planning-seed-slot';
import { scheduleRowsOf } from './script-route';
import { VIRAL_ELEMENTS, elementsFitting } from './viral-elements';
import type { PlanningHistoryEntry } from './planning-history';

export const SEED_VERSION = 'planning-seed@v1';
export const planningSeedEnabled = () => process.env.PLANNING_SEED_ENABLED !== '0';

/** 盘点缓存：档案相关字段没变就直接用；变了（或没有）就程序拆 + 一次模型补全，再存回去 */
export async function loadOrBuildInventory(
  db: SupabaseClient, userId: string, profileId: string, profile: Record<string, unknown>,
  ask: (prompt: string) => Promise<string | null>,
): Promise<{ inventory: PlanningInventory; built: boolean }> {
  const hash = inventoryHash(profile);
  try {
    const { data } = await db.from('planning_inventories').select('profile_hash,inventory').eq('profile_id', profileId).eq('user_id', userId).maybeSingle();
    const cached = data && (data as { profile_hash?: string }).profile_hash === hash ? readInventory((data as { inventory?: unknown }).inventory) : null;
    if (cached) return { inventory: cached, built: false };
  } catch { /* 读不到缓存：照常现做 */ }
  const base = extractInventory(profile);
  const source = inventorySource(profile);
  const reply = source.length > 40 ? await ask(inventoryPrompt(source)).catch(() => null) : null;
  const inventory = mergeInventories(base, reply ? parseInventoryReply(reply, source) : null);
  try {
    await db.from('planning_inventories').upsert({ profile_id: profileId, user_id: userId, profile_hash: hash, inventory: { ...inventory, version: INVENTORY_VERSION }, updated_at: new Date().toISOString() });
  } catch { /* 存不了下次再做 */ }
  return { inventory, built: true };
}

/** 策略卡的倾向（多做 / 少做 / 试过没成）换成抽样权重的原文 */
export async function loadStrategyWeights(db: SupabaseClient, userId: string, profileId: string) {
  try {
    const { data } = await db.from('account_work_insights').select('insight').eq('user_id', userId).eq('profile_id', profileId).maybeSingle();
    const insight = (data as { insight?: Record<string, unknown> } | null)?.insight ?? {};
    const review = insight.review as { strategy?: { doMore?: string[]; doLess?: string[] } } | undefined;
    const memory = insight.reviewMemory as { dropped?: { name: string }[]; verified?: { name: string }[] } | undefined;
    return {
      more: [...(review?.strategy?.doMore ?? []), ...(memory?.verified ?? []).map(v => v.name)],
      less: review?.strategy?.doLess ?? [],
      dropped: (memory?.dropped ?? []).map(v => v.name),
    };
  } catch {
    return {};
  }
}

export interface PlanningSeedInput {
  taskType: string;
  query: string;
  /** 方向：用户选的个数 */
  count?: number;
  requestId: string;
  inventory: PlanningInventory | null;
  updates: AccountUpdate[];
  history: PlanningHistoryEntry[];
  industryKeys: string[];
  weights?: { more?: string[]; less?: string[]; dropped?: string[] };
}

export interface PlanningSeedOutput {
  block: string;
  info: { spareSeeds: string[]; seedVersion: string; shortage?: string; seeds: string[] };
}

/** 抽本批种子、写成提示词段落；没有盘点时给兜底说明 */
export function buildPlanningSeeds(i: PlanningSeedInput): PlanningSeedOutput {
  const empty = { block: PLANNING_SEED_FALLBACK, info: { spareSeeds: [], seedVersion: SEED_VERSION, seeds: [] } };
  if (!i.inventory) return empty;
  const { inventory, notes } = mergeUpdates(i.inventory, i.updates);
  const elements = elementsFitting(VIRAL_ELEMENTS.map(e => e.id), i.industryKeys).ids
    .map(id => VIRAL_ELEMENTS.find(e => e.id === id)?.name).filter((x): x is string => !!x);
  const monthly = i.taskType === '内容规划';
  const rows = monthly ? scheduleRowsOf(i.query) : [];
  const free = monthly ? 0 : 2;
  const requested = monthly ? rows.length : Math.max(1, i.count ?? 12);
  const n = monthly ? rows.length : Math.max(3, requested - free);
  if (!n) return empty;
  const result = samplePlanningSeeds({
    inventory, n, roles: monthly ? rows.map(r => r.role) : undefined, elements,
    history: i.history, weights: i.weights, seed: i.requestId, spare: 4,
  });
  if (!result.seeds.length) return { ...empty, block: PLANNING_SEED_FALLBACK + (result.shortage ? `\n素材缺口：${result.shortage}。在开头思路段用一句话告诉用户还缺哪类素材。` : '') };
  if (monthly) result.seeds.forEach((s, idx) => { s.slot = rows[idx]?.slot ?? idx + 1; });
  const block = renderSeedBlock(result, {
    task: monthly ? '内容规划' : '创作方向', requested: monthly ? undefined : requested, free,
    expand: i.query.includes('【任务：在编导带来的方向上继续拓展】'), notes,
  });
  return { block, info: { spareSeeds: result.spare.map(seedLine), seedVersion: SEED_VERSION, shortage: result.shortage || undefined, seeds: result.seeds.map(seedSignature) } };
}
