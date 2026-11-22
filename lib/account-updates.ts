/**
 * 账号近况（2026-11-22 产品方：要有一处专门收集账号和使用人这段时间的情况，传给各个创作板块）。
 *
 * 档案、前采、人设事实卡都是静态的，建好以后很少改；真正让内容戳中的往往是这段时间的事：
 * 上了新品、在做活动、来了新员工、客人最近常问什么、这周谁有空出镜。没有这些，模型只能每次围着档案那几样打转。
 *
 * 守住的规矩（都是以前踩过的坑）：
 *   - 每条带有效期，过期自动不再带（以前旧方向里的季节、场地被一直带进新结果，就是因为没有过期）；
 *   - 分清「已发生」和「计划中」：计划中的只能写成计划或待拍，不能写成已经发生；
 *   - 按板块分发，不是全塞（UPDATE_SCOPE_BY_TASK）；写单条脚本的不给，免得被带偏；
 *   - 和人设事实卡冲突时，年限、籍贯这类长期事实仍以事实卡为准；有时效的事以近况为准。
 */

export const UPDATE_KINDS = ['上新', '活动', '客流', '客人反馈', '人员', '拍摄条件', '想法', '其他'] as const;
export type UpdateKind = typeof UPDATE_KINDS[number];
export const UPDATE_STATUSES = ['已发生', '计划中'] as const;
export type UpdateStatus = typeof UPDATE_STATUSES[number];

export const UPDATE_KIND_HINTS: Record<UpdateKind, string> = {
  上新: '新菜、新品、新服务',
  活动: '团购、节日、店庆、优惠',
  客流: '最近客多客少、哪个时段变了',
  客人反馈: '客人最近常问、常夸、常抱怨的',
  人员: '新来的员工、谁有空出镜',
  拍摄条件: '这段时间能拍什么、不能拍什么',
  想法: '老板最近最想解决的事',
  其他: '',
};

export const UPDATE_TTL_DAYS = [7, 14, 30] as const;
export const DEFAULT_UPDATE_TTL_DAYS = 14;
export const UPDATE_MAX_ACTIVE = 30;
export const UPDATE_CONTENT_MAX = 200;

export interface AccountUpdate {
  id: string;
  kind: UpdateKind;
  status: UpdateStatus;
  content: string;
  createdAt: string;
  expiresAt: string;
}

/** 库里的一行 → 近况；字段不对的丢掉 */
export function readAccountUpdate(row: unknown): AccountUpdate | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  const kind = UPDATE_KINDS.find(k => k === r.kind);
  const status = UPDATE_STATUSES.find(s => s === r.status) ?? '已发生';
  const content = typeof r.content === 'string' ? r.content.trim().slice(0, UPDATE_CONTENT_MAX) : '';
  if (!kind || !content || typeof r.id !== 'string') return null;
  return { id: r.id, kind, status, content, createdAt: String(r.created_at ?? r.createdAt ?? ''), expiresAt: String(r.expires_at ?? r.expiresAt ?? '') };
}

/** 页面提交的一条 → 要存的字段；不合格返回错误说明 */
export function parseUpdateInput(body: unknown, now = Date.now()): { kind: UpdateKind; status: UpdateStatus; content: string; expires_at: string } | { error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const kind = UPDATE_KINDS.find(k => k === b.kind);
  if (!kind) return { error: '请选一个类别' };
  const content = typeof b.content === 'string' ? b.content.trim() : '';
  if (content.length < 2) return { error: '写一句发生了什么' };
  if (content.length > UPDATE_CONTENT_MAX) return { error: `一条最多 ${UPDATE_CONTENT_MAX} 字，分成几条写` };
  const status = UPDATE_STATUSES.find(s => s === b.status) ?? '已发生';
  const days = UPDATE_TTL_DAYS.find(d => d === Number(b.ttlDays)) ?? DEFAULT_UPDATE_TTL_DAYS;
  return { kind, status, content, expires_at: new Date(now + days * 86_400_000).toISOString() };
}

/** 还在有效期内的 */
export function activeUpdates(items: AccountUpdate[], now = Date.now()): AccountUpdate[] {
  return items.filter(u => !u.expiresAt || Date.parse(u.expiresAt) > now)
    .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
}

/** 各创作板块拿哪些近况（按 taskType）。没列的板块不拿 */
export const UPDATE_SCOPE_BY_TASK: Record<string, 'all' | 'shooting'> = {
  创作方向: 'all',
  内容规划: 'all',
  选题策划: 'all',
  起号方案: 'all',
  分镜脚本: 'shooting',
};

const dateOf = (iso: string) => (iso ? iso.slice(5, 10).replace('-', '月') + '日' : '');

/** 写进提示词的一段。scope=shooting 只给拍摄条件、人员两类 */
export function accountUpdatesBlock(items: AccountUpdate[], scope: 'all' | 'shooting' | undefined, now = Date.now()): string {
  if (!scope) return '';
  const list = activeUpdates(items, now).filter(u => scope === 'all' || u.kind === '拍摄条件' || u.kind === '人员').slice(0, UPDATE_MAX_ACTIVE);
  if (!list.length) return '';
  return [
    '',
    '',
    '## 🗞 账号近况（这段时间的情况，编导或老板记的）',
    ...list.map(u => `- 【${u.kind}｜${u.status}】${u.content}${u.createdAt ? `（${dateOf(u.createdAt)}记）` : ''}`),
    '',
    '- 「已发生」的可以当事实用；「计划中」的只能写成计划、预告或待拍，不写成已经发生。',
    '- 近况说的是这段时间的事；年限、籍贯、经历这类长期事实仍以人设事实卡为准。',
    scope === 'all' ? '- 和本轮目的相关的近况优先用上；不相关的不硬塞。不要在结果里提「近况」这个词。' : '- 只按这些情况安排能拍的镜头和出镜人，不改内容本身。',
  ].join('\n');
}
