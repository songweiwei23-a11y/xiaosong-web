/**
 * 创作方向、内容规划的「近期已出」（2026-11-22 同质化整改）。
 *
 * 排查结论：两个板块看不到自己上一次出过什么——
 *   - lib/creative-history 的 HISTORY_IN_GENERATION 关着（10-31 怕旧方向把季节、场地带进来）；
 *   - 创作窗口历史只给前 160 字（去掉标题后正好是「这个方向的思路」那段），一个方向名都带不进去；
 *   - 「已经做过」清单只收已拍、已发的作品；
 *   同时又续接 Dify 会话（记忆 20 条），模型看到上次整份成稿就照抄。线上同档案相邻两次约 26–29% 的方向几乎一样。
 * 现在两个板块不续接会话，改由这里从库里读最近几份成稿，只取方向名、主角类别、主元素给模型避重；
 * 完整的「方向名｜母题摘要」只给程序比对，不进提示词。
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { historyProfileFilter } from './profile-history';
import { hasConcreteScene } from './scene-words';
import { roleKindOf } from './planning-roles';
import { cardTitle, planningCardsOf, planningElement, planningHistoryLine } from './script-route';

export const PLANNING_HISTORY_TASKS = ['创作方向', '内容规划'] as const;
/** 每次开新 Dify 会话、改用「近期已出」避重的板块 */
export const FRESH_PLANNING_TASKS = new Set<string>(PLANNING_HISTORY_TASKS);
/** 读最近几份成稿 */
export const PLANNING_HISTORY_RUNS = 5;
/** 提示词里最多列几条 */
export const PLANNING_HISTORY_MAX = 30;

export interface PlanningHistoryEntry {
  title: string;
  /** 主角角色类别 */
  role: string;
  element: string;
  /** 方向名｜人货场切点｜人群时刻｜写作对象（程序比对用） */
  line: string;
}

/** 从若干份成稿里解析出方向卡（新的在前），同名去重 */
export function planningHistoryOf(results: string[]): PlanningHistoryEntry[] {
  const seen = new Set<string>();
  const out: PlanningHistoryEntry[] = [];
  for (const result of results) {
    for (const card of planningCardsOf(result || '')) {
      const title = cardTitle(card);
      const key = title.replace(/[^\p{L}\p{N}]/gu, '');
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const pgp = card.match(/^[\t >-]*人货场切点\s*[:：]\s*(.+)$/mu)?.[1] ?? '';
      out.push({ title, role: roleKindOf(pgp.split(/\s*[×xX＊*]\s*/u)[0]), element: planningElement(card), line: planningHistoryLine(card) });
    }
  }
  return out;
}

/** 给模型看的避重清单：只有方向名、主角类别、主元素；方向名里带场地、设备字样的不给（和 lib/done-list 同一条规矩） */
export function planningHistoryBlock(entries: PlanningHistoryEntry[]): string {
  const rows = entries.filter(e => !hasConcreteScene(e.title)).slice(0, PLANNING_HISTORY_MAX)
    .map(e => `- 「${e.title}」${[e.role && `主角：${e.role}`, e.element && `主元素：${e.element}`].filter(Boolean).join('，')}`);
  if (!rows.length) return '';
  return [
    '',
    '',
    `## 这个账号最近已经出过的方向（${rows.length} 个，只用来避开重复，不是参考素材）`,
    ...rows,
    '- 这一批不要再出和上面同一件事、同一个人货场的方向，换个说法也算重复；同一个主角可以换货、换场景、换人群时刻、换爆款元素。',
    '- 上面方向名里的季节、时令、地点和细节一律不带进新内容；本轮的时间和季节以「当前时间」和本次输入为准。',
    '- 不要在结果里提到这份清单，也不要写「和以前不同」之类的话。',
  ].join('\n');
}

/** 读当前档案最近几份方向、规划成稿。读不到返回空，不挡生成 */
export async function loadPlanningHistory(db: SupabaseClient, userId: string, profileId: string | null): Promise<PlanningHistoryEntry[]> {
  try {
    let query = db.from('script_history').select('result').eq('user_id', userId)
      .in('task_type', [...PLANNING_HISTORY_TASKS]).order('created_at', { ascending: false }).order('id').limit(PLANNING_HISTORY_RUNS);
    const filter = historyProfileFilter(profileId || 'default');
    if (filter) query = query.or(filter);
    const { data, error } = await query;
    if (error || !data?.length) return [];
    return planningHistoryOf(data.map(r => String((r as { result?: unknown }).result ?? '')));
  } catch {
    return [];
  }
}
