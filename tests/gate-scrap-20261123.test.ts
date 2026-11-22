// 首页门票「报废」（2026-11-23，产品方要求）：管理员发的任何门票都能直接报废；报废后凭它进来的人
// （含已登录、已有使用记录的）下一次请求（页面和接口）就被挡回门票页，新的人也不能再用这条链接；管理员不受影响；
// 没报废的门票照常可用。这里用内存里的假数据库，跑真实的 lib/gate-tickets + lib/site-gate。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const h = vi.hoisted(() => {
  type Row = Record<string, any>;
  const tables: Record<string, Row[]> = {};
  const reset = () => {
    for (const k of Object.keys(tables)) delete tables[k];
    Object.assign(tables, {
      gate_tickets: [],
      gate_device_passes: [],
      gate_ticket_users: [],
      gate_user_blocks: [],
      site_gate_settings: [{ id: 1, enabled: true, admin_login: false }],
      admin_roles: [{ user_id: 'admin-1', role: 'admin' }],
      user_settings: [],
      script_history: [],
      usage_events: [],
    });
  };
  reset();
  let seq = 0;
  const now = () => new Date().toISOString();

  type Filter = (r: Row) => boolean;
  class Query {
    private op: 'select' | 'update' | 'insert' | 'upsert' | 'delete' = 'select';
    private cols = '*';
    private filters: Filter[] = [];
    private payload: any;
    private conflict: string[] = [];
    private ignoreDuplicates = false;
    private mode: 'many' | 'maybe' | 'single' = 'many';
    private max = Infinity;
    constructor(private table: string) {}
    select(cols = '*') {
      if (this.op === 'select') this.cols = cols;
      return this;
    }
    eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
    is(c: string, v: null) { this.filters.push((r) => (r[c] ?? null) === v); return this; }
    not(c: string, _op: 'is', v: null) { this.filters.push((r) => (r[c] ?? null) !== v); return this; }
    in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(r[c])); return this; }
    order() { return this; }
    limit(n: number) { this.max = n; return this; }
    maybeSingle() { this.mode = 'maybe'; return this; }
    single() { this.mode = 'single'; return this; }
    update(p: Row) { this.op = 'update'; this.payload = p; return this; }
    insert(p: Row | Row[]) { this.op = 'insert'; this.payload = p; return this; }
    upsert(p: Row | Row[], o: { onConflict?: string; ignoreDuplicates?: boolean } = {}) {
      this.op = 'upsert';
      this.payload = p;
      this.conflict = (o.onConflict ?? 'id').split(',');
      this.ignoreDuplicates = !!o.ignoreDuplicates;
      return this;
    }
    delete() { this.op = 'delete'; return this; }
    then(ok: (v: any) => unknown, bad?: (e: unknown) => unknown) {
      return Promise.resolve(this.run()).then(ok, bad);
    }
    private withDefaults(r: Row): Row {
      if (this.table === 'gate_tickets') {
        return { id: `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`, created_at: now(), devices_used: 0, max_devices: 3, revoked_at: null, revocable: true, scrapped_at: null, scrap_reason: null, scrapped_by: null, claim_until: null, last_claimed_at: null, label: '', ...r };
      }
      if (this.table === 'gate_device_passes') return { created_at: now(), user_id: null, ...r };
      if (this.table === 'gate_ticket_users') return { first_seen_at: now(), last_seen_at: now(), ...r };
      if (this.table === 'gate_user_blocks') return { blocked_at: now(), hard: false, ticket_id: null, ...r };
      return { ...r };
    }
    private run() {
      const rows = tables[this.table];
      if (!rows) return { data: null, error: { message: `relation "${this.table}" does not exist`, code: '42P01' } };
      const matched = rows.filter((r) => this.filters.every((f) => f(r)));
      let out: Row[] = [];
      if (this.op === 'select') {
        out = matched.slice(0, this.max).map((r) => {
          const copy = { ...r };
          if (this.cols.includes('ticket:gate_tickets')) copy.ticket = tables.gate_tickets.find((t) => t.id === r.ticket_id) ?? null;
          return copy;
        });
      } else if (this.op === 'update') {
        matched.forEach((r) => Object.assign(r, this.payload));
        out = matched;
      } else if (this.op === 'insert') {
        const list = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((r: Row) => this.withDefaults(r));
        rows.push(...list);
        out = list;
      } else if (this.op === 'upsert') {
        for (const p of Array.isArray(this.payload) ? this.payload : [this.payload]) {
          const hit = rows.find((r) => this.conflict.every((k) => r[k] === p[k]));
          if (hit) {
            if (!this.ignoreDuplicates) Object.assign(hit, p);
            out.push(hit);
          } else {
            const row = this.withDefaults(p);
            rows.push(row);
            out.push(row);
          }
        }
      } else {
        for (const r of matched) rows.splice(rows.indexOf(r), 1);
        out = matched;
      }
      if (this.mode === 'many') return { data: out, error: null };
      if (this.mode === 'single' && out.length !== 1) return { data: null, error: { message: 'not single' } };
      return { data: out[0] ?? null, error: null };
    }
  }

  const rpc = async (name: string, a: Row) => {
    if (name === 'claim_gate_ticket') {
      const t = tables.gate_tickets.find((x) => x.secret_hash === a.p_secret_hash);
      if (!t) return { data: { ok: false, reason: 'not_found' }, error: null };
      if (t.revoked_at) return { data: { ok: false, reason: 'revoked' }, error: null };
      if (t.devices_used >= t.max_devices) return { data: { ok: false, reason: 'full' }, error: null };
      tables.gate_device_passes.push({ cookie_hash: a.p_cookie_hash, ticket_id: t.id, created_at: now(), user_id: null, expires_at: new Date(Date.now() + 86_400_000).toISOString() });
      t.devices_used += 1;
      return { data: { ok: true }, error: null };
    }
    if (name === 'scrap_gate_ticket') {
      const t = tables.gate_tickets.find((x) => x.id === a.p_ticket_id);
      if (!t) return { data: { ok: false, reason: 'not_found' }, error: null };
      const users = new Set<string>([
        ...tables.gate_ticket_users.filter((r) => r.ticket_id === t.id).map((r) => r.user_id),
        ...tables.gate_device_passes.filter((r) => r.ticket_id === t.id && r.user_id).map((r) => r.user_id),
      ]);
      for (const user_id of users) {
        const hit = tables.gate_user_blocks.find((b) => b.user_id === user_id);
        if (hit) Object.assign(hit, { ticket_id: t.id, hard: true, blocked_at: now() });
        else tables.gate_user_blocks.push({ user_id, ticket_id: t.id, hard: true, blocked_at: now() });
      }
      const already = !!t.scrapped_at;
      t.revoked_at ??= now();
      t.scrapped_at ??= now();
      t.scrapped_by ??= a.p_by;
      t.scrap_reason ??= a.p_reason || null;
      return { data: { ok: true, users: users.size, already }, error: null };
    }
    return { data: null, error: { message: `Could not find the function ${name}` } };
  };

  const client = {
    from: (t: string) => new Query(t),
    rpc,
    auth: { admin: { getUserById: async (id: string) => ({ data: { user: { id, email: `${id}@example.com` } }, error: null }) } },
  };
  const logs: Row[] = [];
  return { tables, reset, client, logs };
});

vi.mock('@supabase/supabase-js', () => ({ createClient: () => h.client }));
vi.mock('@/lib/admin-auth', () => ({
  requireAdminPermission: async () => ({ userId: 'admin-1', email: 'admin@example.com', role: 'admin' }),
  getServiceSupabase: () => h.client,
}));
vi.mock('@/lib/admin-logger', async (orig) => ({
  ...(await orig<typeof import('@/lib/admin-logger')>()),
  logAdminAction: async (entry: Record<string, unknown>) => { h.logs.push(entry); },
}));

const gate = await import('@/lib/gate-tickets');
const { siteGateResponse, SITE_GATE_COOKIE } = await import('@/lib/site-gate');
const route = await import('@/app/api/admin/gate/route');

const page = (path: string, cookie?: string) =>
  new NextRequest(`https://www.biandao.icu${path}`, cookie ? { headers: { cookie: `${SITE_GATE_COOKIE}=${cookie}` } } : undefined);
/** 跑真实的首页拦截（中间件里那一段）：返回 'pass' 放行，'gate' 挡回门票页，'claim' 去领门票 */
async function visit(opts: { path?: string; cookie?: string; user?: string | null } = {}) {
  const res = await siteGateResponse(page(opts.path ?? '/dashboard', opts.cookie), undefined, async () => opts.user ?? null);
  if (!res) return 'pass';
  if ((res.headers.get('x-middleware-rewrite') || '').includes('/gate')) return 'gate';
  if ((res.headers.get('location') || '').includes('/api/gate/claim')) return 'claim';
  return `other:${res.status}`;
}

async function invite(label: string, revocable = true) {
  const created = await gate.createInviteTicket({ label, claimDays: 7, maxDevices: 5, createdBy: 'admin-1', revocable });
  return created;
}
async function enter(secret: string): Promise<string> {
  const r = await gate.claimTicket(secret);
  if (!r.ok) throw new Error(`进门失败：${r.reason}`);
  return r.cookieSecret;
}

beforeEach(() => {
  h.reset();
  h.logs.length = 0;
  gate.resetGateCaches();
});

describe('报废后：凭这张门票进来的人被挡回门票页', () => {
  it('旧会话（已登录、还带着这张门票的设备通行）下一次打开页面就被挡；接口也拒绝', async () => {
    const a = await invite('甲');
    const cookie = await enter(a.secret);
    expect(await visit({ cookie, user: 'u1' })).toBe('pass'); // 进门并登录，记下 u1 凭甲进来
    expect(await gate.apiGateBlocked('u1', cookie)).toBe(false);

    await gate.scrapTicket(a.id, 'admin-1', '泄露机密');

    // 缓存是热的也要立即生效：不等 30 秒
    expect(await visit({ cookie, user: 'u1' })).toBe('gate');
    expect(await gate.apiGateBlocked('u1', cookie)).toBe(true);
  });

  it('关掉浏览器后只靠登录状态的老账号，哪怕已经有使用记录，也被挡（报废不看使用记录）', async () => {
    const a = await invite('甲');
    const cookie = await enter(a.secret);
    await visit({ cookie, user: 'u1' });
    h.tables.script_history.push({ id: 'h1', user_id: 'u1' });
    h.tables.usage_events.push({ id: 'e1', user_id: 'u1' });
    // 关掉浏览器、设备通行在退出时被删：进门记录仍在 gate_ticket_users
    await gate.revokeDevicePass(cookie);
    expect(await visit({ user: 'u1' })).toBe('pass');

    await gate.scrapTicket(a.id, 'admin-1');

    expect(await visit({ user: 'u1' })).toBe('gate');
    expect(await visit({ path: '/', user: 'u1' })).toBe('gate');
    expect(await gate.apiGateBlocked('u1', '')).toBe(true);
  });

  it('新访问：没登录的设备拿着旧通行被挡；再用这条链接领通行也领不到', async () => {
    const a = await invite('甲');
    const cookie = await enter(a.secret);
    expect(await visit({ cookie })).toBe('pass');

    await gate.scrapTicket(a.id, 'admin-1');

    expect(await visit({ cookie })).toBe('gate');
    expect(await gate.claimTicket(a.secret)).toEqual({ ok: false, reason: 'revoked' });
  });

  it('「不可撤销」的门票也能报废', async () => {
    const b = await invite('乙', false);
    const cookie = await enter(b.secret);
    await visit({ cookie, user: 'u2' });
    const result = await gate.scrapTicket(b.id, 'admin-1', '违规');
    expect(result.users).toBe(1);
    expect(await visit({ cookie, user: 'u2' })).toBe('gate');
    const row = h.tables.gate_tickets.find((t) => t.id === b.id)!;
    expect(row.scrapped_by).toBe('admin-1');
    expect(row.scrap_reason).toBe('违规');
    expect(row.revoked_at).toBeTruthy();
  });
});

describe('报废不误伤', () => {
  it('管理员凭这张门票进来过，报废后照样能进（页面和接口）', async () => {
    const a = await invite('甲');
    const cookie = await enter(a.secret);
    await visit({ cookie, user: 'admin-1' });
    await gate.scrapTicket(a.id, 'admin-1');
    expect(await visit({ user: 'admin-1' })).toBe('pass');
    expect(await visit({ cookie, user: 'admin-1' })).toBe('pass');
    expect(await gate.apiGateBlocked('admin-1', cookie)).toBe(false);
  });

  it('没报废的门票照常可用：别的门票进来的人不受影响，新的人也能用它进门', async () => {
    const a = await invite('甲');
    const c = await invite('丙');
    const ca = await enter(a.secret);
    const cc = await enter(c.secret);
    await visit({ cookie: ca, user: 'u1' });
    await visit({ cookie: cc, user: 'u3' });

    await gate.scrapTicket(a.id, 'admin-1');

    expect(await visit({ cookie: cc, user: 'u3' })).toBe('pass');
    expect(await visit({ user: 'u3' })).toBe('pass');
    expect(await gate.apiGateBlocked('u3', cc)).toBe(false);
    const fresh = await enter(c.secret);
    expect(await visit({ cookie: fresh })).toBe('pass');
  });

  it('被挡的人拿到新门票重新进门：解除拦截，之后只靠登录也能进', async () => {
    const a = await invite('甲');
    const ca = await enter(a.secret);
    await visit({ cookie: ca, user: 'u1' });
    await gate.scrapTicket(a.id, 'admin-1');
    expect(await visit({ user: 'u1' })).toBe('gate');

    const n = await invite('甲的新门票');
    const cn = await enter(n.secret);
    expect(await visit({ cookie: cn, user: 'u1' })).toBe('pass');
    expect(await visit({ user: 'u1' })).toBe('pass');
  });

  it('旧的「撤销」拦截（不是报废）仍然按 10-24 的规则：有使用记录的不挡', async () => {
    h.tables.gate_user_blocks.push({ user_id: 'old', ticket_id: null, hard: false, blocked_at: new Date().toISOString() });
    h.tables.usage_events.push({ id: 'e', user_id: 'old' });
    expect(await gate.accountGateBlocked('old')).toBe(false);
    h.tables.gate_user_blocks.push({ user_id: 'fresh', ticket_id: null, hard: false, blocked_at: new Date().toISOString() });
    expect(await gate.accountGateBlocked('fresh')).toBe(true);
  });
});

describe('拦截规则（纯函数）', () => {
  it('报废（hard）不看使用记录；管理员永远不拦；不在名单不拦', () => {
    expect(gate.accountBlockedBy({ listed: true, isAdmin: false, hasHistory: true, hard: true })).toBe(true);
    expect(gate.accountBlockedBy({ listed: true, isAdmin: true, hasHistory: false, hard: true })).toBe(false);
    expect(gate.accountBlockedBy({ listed: false, isAdmin: false, hasHistory: false, hard: true })).toBe(false);
  });
});

describe('后台接口', () => {
  const post = (body: unknown) =>
    route.POST(new Request('https://www.biandao.icu/api/admin/gate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));

  it('报废：记原因和操作日志；列表显示已报废和进来的人；能查到进来的人和是否被挡', async () => {
    const a = await invite('甲');
    const cookie = await enter(a.secret);
    await visit({ cookie, user: 'u1' });

    const res = await post({ action: 'scrap', id: a.id, reason: '窃取机密' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, users: 1 });
    expect(h.logs).toEqual([expect.objectContaining({ action: 'scrap_gate_ticket', target_id: a.id, details: expect.objectContaining({ reason: '窃取机密' }) })]);

    const list = await (await route.GET(new Request('https://www.biandao.icu/api/admin/gate'))).json();
    expect(list.tickets[0]).toMatchObject({ id: a.id, status: 'scrapped', scrap_reason: '窃取机密', users: 1 });

    const users = await (await route.GET(new Request(`https://www.biandao.icu/api/admin/gate?users=${a.id}`))).json();
    expect(users.users).toEqual([expect.objectContaining({ user_id: 'u1', email: 'u1@example.com', blocked: true, admin: false })]);
  });

  it('旧的 revoke 动作也按报废处理（不可撤销的门票也能报废）', async () => {
    const b = await invite('乙', false);
    const res = await post({ action: 'revoke', id: b.id });
    expect(res.status).toBe(200);
    expect(h.tables.gate_tickets.find((t) => t.id === b.id)!.scrapped_at).toBeTruthy();
  });
});

describe('立即生效的前提（源码守护）', () => {
  const root = path.resolve(__dirname, '..');
  it('中间件跑 Node 运行时（和接口同一个进程，共用门票缓存）', () => {
    const src = readFileSync(path.join(root, 'middleware.ts'), 'utf8');
    expect(src).toMatch(/runtime:\s*'nodejs'/);
  });

  it('门票缓存放在进程全局上，报废时清掉', () => {
    const src = readFileSync(path.join(root, 'lib/gate-tickets.ts'), 'utf8');
    expect(src).toMatch(/Symbol\.for\('kaiwu\.gate-tickets\.cache/);
    expect(src).toMatch(/export async function scrapTicket[\s\S]*?resetGateCaches\(\)/);
  });

  it('后台页面有报废按钮和「进来的人」', () => {
    const src = readFileSync(path.join(root, 'app/admin/site-access/page.tsx'), 'utf8');
    expect(src).toContain('action: "scrap"');
    expect(src).toContain('进来的人');
    expect(src).not.toContain('action: "revoke"');
  });
});
