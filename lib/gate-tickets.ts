/**
 * 首页拦截（第一道）的门票（2026-10-16，服务端）。
 *
 * - 管理员发邀请门票（kind = invite）：给某个人，有进门期限和设备数上限，随时可撤销。
 * - 管理员自己有一张长期门票（kind = admin）：新设备上用它直接过第一道，不依赖登录。
 * - 门票原文只在生成时显示一次，库里只存摘要（sha256）。
 * - 用门票进门后，浏览器拿到一个设备通行 Cookie（随机串），库里只存它的摘要。进门后 30 天有效；门票撤销即失效。
 *
 * 读库都有短缓存（设置 30 秒、设备通行 30 秒、管理员身份 60 秒），撤销最多晚 30 秒生效。
 * 读库失败时：设备通行 / 站点开关沿用最近一次的结果；从没读到过就关门（宁可挡住，不敞开）。
 * 数据库里还没有这些表（迁移没跑）时，首页不拦，免得部署后锁站。
 *
 * 纯规则（解析门票、提示语、状态）在 lib/gate-ticket-format，前后端共用。
 */
import { createClient } from '@supabase/supabase-js';
import { supabaseFetch } from '@/lib/supabase/fetch';
import { ticketStatus, type TicketKind, type TicketStatus } from '@/lib/gate-ticket-format';

/**
 * 设备通行在服务器上保留的天数。浏览器里它是会话 Cookie（关掉浏览器就没了），这里只是兜底：
 * 一天以后不管怎样都失效。登录了的账号不靠它（见 lib/site-gate）。
 */
export const DEVICE_PASS_DAYS = 1;
export const ADMIN_MAX_DEVICES = 10;

const TTL_SETTINGS_MS = 30_000;
const TTL_PASS_MS = 30_000;
const TTL_ADMIN_MS = 60_000;
/** 账号是否被撤销门票：30 秒内生效（和设备通行一样） */
const TTL_BLOCK_MS = 30_000;
/** 设备通行和账号的关联：同一台设备、同一个账号，10 分钟只写一次库 */
const TTL_ADMIT_MS = 10 * 60_000;

/** 随机串（密码学随机数）：门票用 24 字节（32 位），设备通行用 32 字节 */
export function newSecret(bytes = 24): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** 摘要：库里存的、Cookie 比对用的都是它，原文不落库 */
export async function hashSecret(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`kaiwu-gate:v2:${secret}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// ───── 库操作 ─────

const MISSING_SCHEMA = /does not exist|Could not find the table|Could not find the function|schema cache|42P01|42883|PGRST20[45]/i;

function isMissingSchema(e: unknown): boolean {
  const detail = e instanceof Error ? `${e.message} ${(e as { code?: string }).code ?? ''}` : String(e);
  return MISSING_SCHEMA.test(detail);
}

function db() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: supabaseFetch },
  });
}

interface Cached<T> { at: number; value: T }

/**
 * 缓存放在进程全局（globalThis）上，而不是模块变量：中间件（首页拦截）和后台接口是两份打包产物，
 * 模块变量各有一份，后台报废门票时清不到中间件那份，要等 30 秒缓存过期。
 * 中间件改成 Node 运行时（middleware.ts 的 config.runtime）后和接口在同一个进程里，
 * 共用这一份缓存：后台一报废、一清缓存，下一次请求（页面和接口）就重新查库，立即生效。
 * gen：每清一次加一。查库期间缓存被清过（gen 变了）的结果不写回缓存，免得报废前查到的旧结果又被存上 30 秒。
 */
interface GateCacheState {
  gen: number;
  settings: Cached<boolean> | null;
  pass: Map<string, Cached<boolean>>;
  admin: Map<string, Cached<boolean>>;
  block: Map<string, Cached<boolean>>;
  history: Map<string, Cached<boolean>>;
  admit: Map<string, number>;
}
const GATE_CACHE_KEY = Symbol.for('kaiwu.gate-tickets.cache.v1');
const globalStore = globalThis as typeof globalThis & { [GATE_CACHE_KEY]?: GateCacheState };
const cache: GateCacheState = (globalStore[GATE_CACHE_KEY] ??= {
  gen: 0,
  settings: null,
  pass: new Map(),
  admin: new Map(),
  block: new Map(),
  history: new Map(),
  admit: new Map(),
});
const passCache = cache.pass;
const adminCache = cache.admin;
const blockCache = cache.block;
const historyCache = cache.history;
const admitCache = cache.admit;

/** 清掉所有缓存：后台改了开关或门票后调用，本进程（含中间件）立即生效 */
export function resetGateCaches(): void {
  cache.gen += 1;
  cache.settings = null;
  passCache.clear();
  adminCache.clear();
  blockCache.clear();
  historyCache.clear();
  admitCache.clear();
}

/** supabase-js 的错误是普通对象，这里统一成带 code 的 Error，方便判断「表还没建」 */
function asError(error: { message: string; code?: string }): Error {
  return Object.assign(new Error(error.message), { code: error.code });
}

/** 写缓存。gen 是查库前记下的；查库期间缓存被清过，就不写（这个结果可能是报废前的） */
function remember<T>(map: Map<string, Cached<T>>, key: string, value: T, now: number, gen: number = cache.gen) {
  if (gen !== cache.gen) return;
  if (map.size > 5000) map.clear();
  map.set(key, { at: now, value });
}

/** 首页拦截开没开。null = 读不到、又没有缓存：按关门处理 */
export async function gateEnabled(now: number = Date.now()): Promise<boolean | null> {
  const settingsCache = cache.settings;
  if (settingsCache && now - settingsCache.at < TTL_SETTINGS_MS) return settingsCache.value;
  const gen = cache.gen;
  try {
    const { data, error } = await db().from('site_gate_settings').select('enabled').eq('id', 1).maybeSingle();
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    const enabled = data?.enabled === true;
    if (gen === cache.gen) cache.settings = { at: now, value: enabled };
    return enabled;
  } catch (e) {
    if (isMissingSchema(e)) {
      if (gen === cache.gen) cache.settings = { at: now, value: false };
      return false;
    }
    return settingsCache ? settingsCache.value : null;
  }
}

/** 管理员身份：和中间件里 /admin 的判断一致（admin_roles 或 user_settings.is_admin） */
export async function isAdminUser(userId: string, now: number = Date.now()): Promise<boolean> {
  const cached = adminCache.get(userId);
  if (cached && now - cached.at < TTL_ADMIN_MS) return cached.value;
  const gen = cache.gen;
  try {
    const [role, settings] = await Promise.all([
      db().from('admin_roles').select('role').eq('user_id', userId).maybeSingle(),
      db().from('user_settings').select('is_admin').eq('user_id', userId).maybeSingle(),
    ]);
    const ok = !!role.data?.role || settings.data?.is_admin === true;
    remember(adminCache, userId, ok, now, gen);
    return ok;
  } catch {
    return false;
  }
}

/** 这台设备的通行证还有效吗：没过期、门票没撤销、管理员门票的主人还是管理员。读不到就当无效 */
export async function devicePassValid(cookieSecret: string, now: number = Date.now()): Promise<boolean> {
  const key = await hashSecret(cookieSecret);
  const cached = passCache.get(key);
  if (cached && now - cached.at < TTL_PASS_MS) return cached.value;
  const gen = cache.gen;
  try {
    const { data, error } = await db()
      .from('gate_device_passes')
      .select('expires_at, ticket:gate_tickets(kind, revoked_at, created_by)')
      .eq('cookie_hash', key)
      .maybeSingle();
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    const ticket = data?.ticket as { kind: TicketKind; revoked_at: string | null; created_by: string } | null | undefined;
    let ok = !!data && new Date(data.expires_at).getTime() > now && !!ticket && !ticket.revoked_at;
    if (ok && ticket!.kind === 'admin') ok = await isAdminUser(ticket!.created_by, now);
    remember(passCache, key, ok, now, gen);
    return ok;
  } catch {
    return cached ? cached.value : false;
  }
}

export type ClaimResult = { ok: true; cookieSecret: string } | { ok: false; reason: string };

/** 用门票进门：成功返回设备通行 Cookie 的原文（只在这一刻给浏览器，库里只有摘要） */
export async function claimTicket(secret: string): Promise<ClaimResult> {
  const secretHash = await hashSecret(secret);
  const { data: ticket, error } = await db()
    .from('gate_tickets')
    .select('kind, created_by')
    .eq('secret_hash', secretHash)
    .maybeSingle();
  if (error) return { ok: false, reason: 'unavailable' };
  if (!ticket) return { ok: false, reason: 'not_found' };
  // 管理员门票：主人已经不是管理员，就不认了
  if (ticket.kind === 'admin' && !(await isAdminUser(ticket.created_by))) return { ok: false, reason: 'invalid' };

  const cookieSecret = newSecret(32);
  const { data, error: rpcError } = await db().rpc('claim_gate_ticket', {
    p_secret_hash: secretHash,
    p_cookie_hash: await hashSecret(cookieSecret),
    p_device_days: DEVICE_PASS_DAYS,
  });
  if (rpcError) return { ok: false, reason: 'unavailable' };
  const result = data as { ok?: boolean; reason?: string } | null;
  if (!result?.ok) return { ok: false, reason: result?.reason ?? 'invalid' };
  resetGateCaches();
  return { ok: true, cookieSecret };
}

/** 给一张门票补发一台设备的通行证（管理员开拦截、重新生成门票时，让自己当前的浏览器不被挡住） */
async function issueDevicePass(ticketId: string): Promise<string> {
  const cookieSecret = newSecret(32);
  const { error } = await db().from('gate_device_passes').insert({
    cookie_hash: await hashSecret(cookieSecret),
    ticket_id: ticketId,
    expires_at: new Date(Date.now() + DEVICE_PASS_DAYS * 86_400_000).toISOString(),
  });
  if (error) throw new Error(`发放设备通行失败：${error.message}`);
  return cookieSecret;
}

export interface CreatedTicket { id: string; secret: string; devicePass?: string }

/** 发一张邀请门票，原文只返回这一次 */
export async function createInviteTicket(input: {
  label: string;
  claimDays: number;
  maxDevices: number;
  createdBy: string;
  /** 能不能撤销，默认能（2026-10-24） */
  revocable?: boolean;
}): Promise<CreatedTicket> {
  const secret = newSecret(24);
  const claimUntil = new Date(Date.now() + input.claimDays * 86_400_000).toISOString();
  const base = {
    kind: 'invite',
    secret_hash: await hashSecret(secret),
    label: input.label.slice(0, 200),
    created_by: input.createdBy,
    claim_until: claimUntil,
    max_devices: input.maxDevices,
  };
  // 迁移没跑时没有 revocable 列：照常生成（按能撤销处理），不因此失败
  let res = await db().from('gate_tickets').insert({ ...base, revocable: input.revocable !== false }).select('id').single();
  if (res.error && /revocable/.test(res.error.message)) res = await db().from('gate_tickets').insert(base).select('id').single();
  const { data, error } = res;
  if (error || !data) throw new Error(error?.message || '生成门票失败');
  return { id: data.id, secret };
}

/**
 * 管理员自己的长期门票。重新生成时，旧的管理员门票立即作废；
 * 当前这台浏览器会拿到新门票的设备通行，不会被挡在外面。
 */
export async function createAdminTicket(adminId: string): Promise<CreatedTicket> {
  const now = new Date().toISOString();
  const { error: revokeError } = await db()
    .from('gate_tickets')
    .update({ revoked_at: now })
    .eq('kind', 'admin')
    .eq('created_by', adminId)
    .is('revoked_at', null);
  if (revokeError) throw new Error(revokeError.message);

  const secret = newSecret(24);
  const { data, error } = await db()
    .from('gate_tickets')
    .insert({
      kind: 'admin',
      secret_hash: await hashSecret(secret),
      label: '管理员长期门票',
      created_by: adminId,
      max_devices: ADMIN_MAX_DEVICES,
    })
    .select('id')
    .single();
  if (error || !data) throw new Error(error?.message || '生成管理员门票失败');
  // 第一次有管理员门票时，首页拦截自动开起来，之后默认一直开着。
  // ignoreDuplicates：已经有设置（比如管理员手动关过）就不动它，免得重新生成门票时把它又打开
  const { error: gateError } = await db()
    .from('site_gate_settings')
    .upsert(
      { id: 1, enabled: true, updated_at: new Date().toISOString(), updated_by: adminId },
      { onConflict: 'id', ignoreDuplicates: true },
    );
  if (gateError) throw new Error(`开启首页拦截失败：${gateError.message}`);
  resetGateCaches();
  const devicePass = await issueDevicePass(data.id);
  return { id: data.id, secret, devicePass };
}

/** 报废门票的原因最多多少字 */
export const SCRAP_REASON_MAX = 200;

export interface ScrapResult {
  /** 这次报废挡在门外的账号数（含管理员；管理员在判断时放行） */
  users: number;
  /** 之前就已经报废过（这次只是把后来补记的账号也挡上） */
  already: boolean;
}

/** 报废门票的错误：门票不存在（接口返回 404）、迁移没执行（接口返回 503 并说明要执行哪个迁移） */
export class ScrapError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 503) {
    super(message);
  }
}

/**
 * 报废一张门票（2026-11-23，产品方要求：管理员发的任何门票都能直接报废）。
 * - 不看「可撤销」选项：不可撤销的门票也能报废；已撤销的门票也能再报废（把挡人升级成不看使用记录）。
 * - 一个事务里：把凭它进来过的账号写进硬拦截名单 → 门票写上撤销、报废时间和操作人。
 * - 完成后清掉进程里的门票缓存：中间件和接口共用这份缓存，下一次请求就生效。
 * 凭它进来的人（含已登录、已有使用记录的）下一次打开页面就回到首页门票页，接口返回 403；管理员不受影响。
 */
export async function scrapTicket(id: string, by: string, reason = ''): Promise<ScrapResult> {
  const { data, error } = await db().rpc('scrap_gate_ticket', {
    p_ticket_id: id,
    p_by: by,
    p_reason: reason.trim().slice(0, SCRAP_REASON_MAX),
  });
  if (error) {
    if (isMissingSchema(asError(error))) {
      throw new ScrapError('还没有执行报废门票的迁移：supabase/migrations/20261123_gate_ticket_scrap.sql', 503);
    }
    throw new ScrapError(`报废没完成：${error.message}`, 503);
  }
  const result = data as { ok?: boolean; reason?: string; users?: number; already?: boolean } | null;
  if (!result?.ok) throw new ScrapError(result?.reason === 'not_found' ? '找不到这张门票' : '报废没完成，请重试', result?.reason === 'not_found' ? 404 : 503);
  resetGateCaches();
  return { users: Number(result.users ?? 0), already: result.already === true };
}

/**
 * 要不要拦这个账号（纯规则）：
 * - 不在拦截名单里、或者是管理员：不拦；
 * - 门票被报废（hard）：拦，不看有没有使用记录（2026-11-23）；
 * - 门票被撤销（旧规则，2026-10-24）：只拦没有使用记录的。
 */
export function accountBlockedBy(input: { listed: boolean; isAdmin: boolean; hasHistory: boolean; hard?: boolean }): boolean {
  if (!input.listed || input.isAdmin) return false;
  return input.hard === true || !input.hasHistory;
}

/** 这张门票能不能撤销。字段没有（迁移没跑）、或者没有读到：按能撤销处理。报废不看这一项 */
export function ticketRevocable(row: { revocable?: boolean | null } | null | undefined): boolean {
  return row?.revocable !== false;
}

/**
 * 这个账号有没有使用记录（生成过内容、用过任何功能）。读不到时按「有」处理：宁可不拦老用户，也不误伤。
 * 只用于旧的「撤销」拦截；报废的拦截不看它。
 */
export async function hasUsageHistory(userId: string, now: number = Date.now()): Promise<boolean> {
  const cached = historyCache.get(userId);
  if (cached && now - cached.at < TTL_BLOCK_MS) return cached.value;
  const cacheGen = cache.gen;
  try {
    const [gen, use] = await Promise.all([
      db().from('script_history').select('id').eq('user_id', userId).limit(1),
      db().from('usage_events').select('id').eq('user_id', userId).limit(1),
    ]);
    if (gen.error || use.error) throw asError((gen.error ?? use.error)!);
    const value = (gen.data?.length ?? 0) > 0 || (use.data?.length ?? 0) > 0;
    remember(historyCache, userId, value, now, cacheGen);
    return value;
  } catch {
    return true;
  }
}

/** 读拦截名单里的这一行。hard 列没有（报废迁移没跑）时退回只读 user_id */
async function readBlock(userId: string): Promise<{ hard: boolean } | null> {
  const res = await db().from('gate_user_blocks').select('user_id, hard').eq('user_id', userId).maybeSingle();
  if (!res.error) return res.data ? { hard: (res.data as { hard?: boolean }).hard === true } : null;
  if (!/hard/.test(res.error.message)) throw asError(res.error);
  const old = await db().from('gate_user_blocks').select('user_id').eq('user_id', userId).maybeSingle();
  if (old.error) throw asError(old.error);
  return old.data ? { hard: false } : null;
}

/**
 * 这个已登录账号是不是被挡在门外（门票被报废或撤销；首页拦截和接口守卫用）。
 * - 管理员不算：管理员报废了自己的门票，也不能把自己锁在门外；
 * - 表还没建：不拦，部署后不锁站；
 * - 读库失败又没有缓存：页面按拦（和首页拦截「宁可挡住」一致）。
 */
export async function accountGateBlocked(userId: string, now: number = Date.now(), failClosed = true): Promise<boolean> {
  if (await isAdminUser(userId, now)) return false;
  const cached = blockCache.get(userId);
  if (cached && now - cached.at < TTL_BLOCK_MS) return cached.value;
  const gen = cache.gen;
  try {
    const row = await readBlock(userId);
    // 报废（hard）：一律拦；撤销：已经有使用记录的老账号不拦（2026-10-24 的规则）
    const hasHistory = !!row && !row.hard && (await hasUsageHistory(userId, now));
    const blocked = accountBlockedBy({ listed: !!row, isAdmin: false, hasHistory, hard: row?.hard });
    remember(blockCache, userId, blocked, now, gen);
    return blocked;
  } catch (e) {
    if (isMissingSchema(e)) return false;
    // 读不到：页面按拦（failClosed）；接口按放行，免得数据库一抖，所有接口都 403
    return cached ? cached.value : failClosed;
  }
}

/**
 * 凭有效的设备通行进门的已登录账号：
 * - 记下这台设备属于谁，并在 gate_ticket_users 里记下「这个账号凭这张门票进来过」（报废时靠它找人；
 *   设备通行退出登录就删，这份记录不删）；
 * - 解除这个账号之前的拦截记录（他已经凭另一张有效门票重新进来了）。
 * 写库失败不影响放行，下一次请求再记。
 */
export async function admitDevice(cookieSecret: string, userId: string, now: number = Date.now()): Promise<void> {
  const key = await hashSecret(cookieSecret);
  const cacheKey = `${key}:${userId}`;
  const seenAt = admitCache.get(cacheKey);
  if (seenAt !== undefined && now - seenAt < TTL_ADMIT_MS) return;
  try {
    const { data: pass, error: linkError } = await db()
      .from('gate_device_passes')
      .update({ user_id: userId })
      .eq('cookie_hash', key)
      .select('ticket_id')
      .maybeSingle();
    if (linkError && !isMissingSchema(asError(linkError))) throw asError(linkError);
    const ticketId = (pass as { ticket_id?: string } | null)?.ticket_id;
    if (ticketId) {
      const { error: seenError } = await db()
        .from('gate_ticket_users')
        .upsert({ ticket_id: ticketId, user_id: userId, last_seen_at: new Date(now).toISOString() }, { onConflict: 'ticket_id,user_id' });
      if (seenError && !isMissingSchema(asError(seenError))) throw asError(seenError);
    }
    const { error: unblockError } = await db().from('gate_user_blocks').delete().eq('user_id', userId);
    if (unblockError && !isMissingSchema(asError(unblockError))) throw asError(unblockError);
    if (admitCache.size > 5000) admitCache.clear();
    admitCache.set(cacheKey, now);
    blockCache.delete(userId);
  } catch {
    // 写不进去不影响放行，下一次请求再记
  }
}

/**
 * 接口守卫用：账号被撤销了、而且这台设备没有有效通行 → 不让调接口。拦截开着才拦（关着的时候不拦）。
 * 只在明确读到「被撤销」时拦；读库失败按放行（页面那一层仍然挡住，见 accountGateBlocked）。
 */
export async function apiGateBlocked(userId: string, cookieSecret: string): Promise<boolean> {
  if (!(await accountGateBlocked(userId, Date.now(), false))) return false;
  if ((await gateEnabled()) === false) return false;
  return !(cookieSecret && (await devicePassValid(cookieSecret)));
}

export interface TicketRow {
  id: string;
  kind: TicketKind;
  label: string;
  created_at: string;
  claim_until: string | null;
  max_devices: number;
  devices_used: number;
  revoked_at: string | null;
  last_claimed_at: string | null;
  /** 能不能撤销（2026-10-24 的旧选项；报废不看它） */
  revocable: boolean;
  /** 报废时间、原因（2026-11-23）。迁移没跑时为 null */
  scrapped_at: string | null;
  scrap_reason: string | null;
  /** 凭这张门票进来过的账号数（登录后用过它的设备通行才算） */
  users: number;
  status: TicketStatus;
}

const TICKET_COLS = 'id, kind, label, created_at, claim_until, max_devices, devices_used, revoked_at, last_claimed_at';

type RawTicket = Omit<TicketRow, 'kind' | 'revocable' | 'status' | 'users' | 'scrapped_at' | 'scrap_reason'> & {
  kind: string;
  revocable?: boolean | null;
  scrapped_at?: string | null;
  scrap_reason?: string | null;
};

/** 读门票：先带上新列，列不存在（迁移没跑）时逐级退回 */
async function selectTickets(): Promise<RawTicket[]> {
  const attempts = [`${TICKET_COLS}, revocable, scrapped_at, scrap_reason`, `${TICKET_COLS}, revocable`, TICKET_COLS];
  let lastError = '';
  for (const cols of attempts) {
    const { data, error } = await db().from('gate_tickets').select(cols).order('created_at', { ascending: false }).limit(200);
    if (!error) return (data ?? []) as unknown as RawTicket[];
    lastError = error.message;
    if (!/revocable|scrapped_at|scrap_reason/.test(error.message)) break;
  }
  throw new Error(lastError);
}

/** 每张门票凭它进来过的账号（gate_ticket_users 加上设备通行上记的账号，去重） */
async function ticketUserIds(ticketIds: string[]): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>();
  if (!ticketIds.length) return out;
  const add = (rows: { ticket_id: string; user_id: string | null }[] | null) => {
    for (const r of rows ?? []) {
      if (!r.user_id) continue;
      if (!out.has(r.ticket_id)) out.set(r.ticket_id, new Set());
      out.get(r.ticket_id)!.add(r.user_id);
    }
  };
  const [seen, passes] = await Promise.all([
    db().from('gate_ticket_users').select('ticket_id, user_id').in('ticket_id', ticketIds).limit(10000),
    db().from('gate_device_passes').select('ticket_id, user_id').in('ticket_id', ticketIds).not('user_id', 'is', null).limit(10000),
  ]);
  if (seen.error && !isMissingSchema(asError(seen.error))) throw new Error(seen.error.message);
  if (passes.error && !isMissingSchema(asError(passes.error))) throw new Error(passes.error.message);
  add(seen.error ? null : (seen.data as { ticket_id: string; user_id: string }[]));
  add(passes.error ? null : (passes.data as { ticket_id: string; user_id: string | null }[]));
  return out;
}

export async function listTickets(now: number = Date.now()): Promise<TicketRow[]> {
  const rows = await selectTickets();
  const users = await ticketUserIds(rows.map((t) => t.id));
  return rows.map((t) => ({
    ...t,
    kind: t.kind as TicketKind,
    revocable: ticketRevocable(t),
    scrapped_at: t.scrapped_at ?? null,
    scrap_reason: t.scrap_reason ?? null,
    users: users.get(t.id)?.size ?? 0,
    status: ticketStatus(
      { kind: t.kind as TicketKind, revoked_at: t.revoked_at, scrapped_at: t.scrapped_at ?? null, claim_until: t.claim_until, devices_used: t.devices_used, max_devices: t.max_devices },
      now,
    ),
  }));
}

export interface TicketUserRow {
  user_id: string;
  email: string | null;
  first_seen_at: string | null;
  last_seen_at: string | null;
  /** 管理员：报废也不挡 */
  admin: boolean;
  /** 现在是不是被挡在门外（在拦截名单里；管理员除外） */
  blocked: boolean;
}

/** 凭这张门票进来过的账号（后台门票列表「进来的人」用）。最近见过的排前面 */
export async function listTicketUsers(ticketId: string): Promise<TicketUserRow[]> {
  const seen = new Map<string, { first: string | null; last: string | null }>();
  const [log, passes] = await Promise.all([
    db().from('gate_ticket_users').select('user_id, first_seen_at, last_seen_at').eq('ticket_id', ticketId).limit(1000),
    db().from('gate_device_passes').select('user_id, created_at').eq('ticket_id', ticketId).not('user_id', 'is', null).limit(1000),
  ]);
  if (log.error && !isMissingSchema(asError(log.error))) throw new Error(log.error.message);
  if (passes.error && !isMissingSchema(asError(passes.error))) throw new Error(passes.error.message);
  for (const r of (log.error ? [] : log.data ?? []) as { user_id: string; first_seen_at: string; last_seen_at: string }[]) {
    seen.set(r.user_id, { first: r.first_seen_at, last: r.last_seen_at });
  }
  for (const r of (passes.error ? [] : passes.data ?? []) as { user_id: string; created_at: string }[]) {
    const prev = seen.get(r.user_id);
    if (!prev) seen.set(r.user_id, { first: r.created_at, last: r.created_at });
    else if (!prev.last || prev.last < r.created_at) prev.last = r.created_at;
  }
  const ids = [...seen.keys()];
  if (!ids.length) return [];
  const { emailsByIds } = await import('@/lib/admin-users');
  const [emails, blocks, admins] = await Promise.all([
    emailsByIds(db(), ids),
    db().from('gate_user_blocks').select('user_id').in('user_id', ids),
    Promise.all(ids.map((id) => isAdminUser(id))),
  ]);
  const blocked = new Set(blocks.error ? [] : (blocks.data ?? []).map((b) => b.user_id as string));
  return ids
    .map((id, i) => ({
      user_id: id,
      email: emails.get(id) ?? null,
      first_seen_at: seen.get(id)!.first,
      last_seen_at: seen.get(id)!.last,
      admin: admins[i],
      blocked: !admins[i] && blocked.has(id),
    }))
    .sort((a, b) => (b.last_seen_at ?? '').localeCompare(a.last_seen_at ?? ''));
}

export async function hasActiveAdminTicket(adminId: string): Promise<boolean> {
  const { data, error } = await db()
    .from('gate_tickets')
    .select('id')
    .eq('kind', 'admin')
    .eq('created_by', adminId)
    .is('revoked_at', null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return !!data;
}

/**
 * 开启或关闭首页拦截。开启时要求当前管理员有自己的长期门票，并给他当前这台浏览器补发一个设备通行，
 * 否则开了拦截自己也进不去。返回：开启时的设备通行原文（要写进 Cookie）。
 */
export async function setGateEnabled(enabled: boolean, adminId: string): Promise<string | null> {
  let devicePass: string | null = null;
  if (enabled) {
    const { data: adminTicket, error } = await db()
      .from('gate_tickets')
      .select('id')
      .eq('kind', 'admin')
      .eq('created_by', adminId)
      .is('revoked_at', null)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!adminTicket) throw new Error('请先生成你的管理员门票，再开启首页拦截');
    devicePass = await issueDevicePass(adminTicket.id);
  }
  const { error } = await db()
    .from('site_gate_settings')
    .upsert({ id: 1, enabled, updated_at: new Date().toISOString(), updated_by: adminId }, { onConflict: 'id' });
  if (error) {
    throw new Error(isMissingSchema(error) ? '首页拦截还没有建表，请先执行 supabase/migrations/20261016_gate_tickets.sql' : error.message);
  }
  resetGateCaches();
  return devicePass;
}

/** 应急登录（提示页上的管理员邮箱 + 密码 + 验证器码）开没开。缺字段或读不到都按关闭处理 */
let adminLoginCache: Cached<boolean> | null = null;
export async function gateAdminLoginEnabled(now: number = Date.now()): Promise<boolean> {
  if (adminLoginCache && now - adminLoginCache.at < TTL_SETTINGS_MS) return adminLoginCache.value;
  try {
    const { data, error } = await db().from('site_gate_settings').select('admin_login').eq('id', 1).maybeSingle();
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    const enabled = data?.admin_login === true;
    adminLoginCache = { at: now, value: enabled };
    return enabled;
  } catch {
    return adminLoginCache ? adminLoginCache.value : false;
  }
}

export async function setAdminLoginEnabled(enabled: boolean, adminId: string): Promise<void> {
  const { error } = await db()
    .from('site_gate_settings')
    .upsert(
      { id: 1, admin_login: enabled, updated_at: new Date().toISOString(), updated_by: adminId },
      { onConflict: 'id' },
    );
  if (error) {
    throw new Error(isMissingSchema(error) ? '还没有执行应急登录的迁移：supabase/migrations/20261017_gate_admin_login.sql' : error.message);
  }
  adminLoginCache = null;
}

/**
 * 作废这台设备的首页通行（退出登录时用）。通行的原文只在浏览器 Cookie 里，这里按摘要删掉库里那一行，
 * 所以就算 Cookie 被复制到别处，也用不了了。之后这台设备再打开首页，必须重新凭邀请链接或门票进门。
 */
export async function revokeDevicePass(cookieSecret: string): Promise<void> {
  const { error } = await db().from('gate_device_passes').delete().eq('cookie_hash', await hashSecret(cookieSecret));
  if (error) throw new Error(error.message);
  resetGateCaches();
}

/**
 * 给管理员签发一台设备的通行（应急登录成功后用）：有有效的管理员门票就用它，没有就新发一张。
 */
export async function issueAdminDevicePass(adminId: string): Promise<string> {
  const { data, error } = await db()
    .from('gate_tickets')
    .select('id')
    .eq('kind', 'admin')
    .eq('created_by', adminId)
    .is('revoked_at', null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (data) {
    const pass = await issueDevicePass(data.id);
    resetGateCaches();
    return pass;
  }
  const created = await createAdminTicket(adminId);
  if (!created.devicePass) throw new Error('发放设备通行失败');
  return created.devicePass;
}
