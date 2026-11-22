// 一次性报废现有的首页门票（2026-11-23，产品方要求「报废之前所有的首页门票」）。
//
// 前提：已经执行 supabase/migrations/20261123_gate_ticket_scrap.sql，并且新代码已经上线
//       （旧代码不认「报废」的硬拦截，已有使用记录的账号会照样进来）。
//
// 用法（在项目目录下，读 .env.local 里的 NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY）：
//   node scripts/scrap-all-gate-tickets.mjs                 只看不改：列出会报废多少张、会挡多少账号
//   node scripts/scrap-all-gate-tickets.mjs --yes           报废所有邀请门票（管理员自己的长期门票保留）
//   加 --include-admin   连管理员长期门票也报废（管理员要重新生成自己的门票；已登录的管理员不受影响）
//   加 --all-accounts    把所有非管理员账号都挡在门外（包括没有进门记录、查不到是哪张门票带进来的老账号）
//   加 --reason "文字"   报废原因（默认「2026-11-23 统一报废旧门票」）
//
// 不管哪种，管理员账号都不会被挡：服务端判断时管理员一律放行。
// 被挡的人凭新发的门票重新进门后自动解除。
import { createClient } from '@supabase/supabase-js';
import { readFileSync, existsSync } from 'node:fs';

function loadEnv() {
  if (!existsSync('.env.local')) return;
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const valueOf = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};
const execute = has('--yes');
const includeAdmin = has('--include-admin');
const allAccounts = has('--all-accounts');
const reason = (valueOf('--reason') || '2026-11-23 统一报废旧门票').slice(0, 200);

loadEnv();
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('缺少 NEXT_PUBLIC_SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY（在项目目录下运行，或先设环境变量）');
  process.exit(1);
}
const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

function fail(what, error) {
  console.error(`${what}失败：${error.message}`);
  if (/scrapped_at|scrap_gate_ticket|gate_ticket_users|hard/.test(error.message)) {
    console.error('看起来还没有执行迁移 supabase/migrations/20261123_gate_ticket_scrap.sql');
  }
  process.exit(1);
}

async function adminIds() {
  const [roles, settings] = await Promise.all([
    db.from('admin_roles').select('user_id'),
    db.from('user_settings').select('user_id').eq('is_admin', true),
  ]);
  if (roles.error) fail('读取管理员', roles.error);
  if (settings.error) fail('读取管理员', settings.error);
  return new Set([...(roles.data ?? []), ...(settings.data ?? [])].map((r) => r.user_id));
}

async function allUserIds() {
  const ids = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) fail('读取账号', error);
    ids.push(...data.users.map((u) => u.id));
    if (data.users.length < 1000) return ids;
  }
}

const { data: tickets, error: ticketError } = await db
  .from('gate_tickets')
  .select('id, kind, label, revoked_at, scrapped_at')
  .is('scrapped_at', null)
  .limit(10000);
if (ticketError) fail('读取门票', ticketError);

const targets = tickets.filter((t) => includeAdmin || t.kind !== 'admin');
const keptAdmin = tickets.filter((t) => t.kind === 'admin' && !includeAdmin);
const ids = targets.map((t) => t.id);

const linked = new Set();
for (let i = 0; i < ids.length; i += 200) {
  const chunk = ids.slice(i, i + 200);
  const [seen, passes] = await Promise.all([
    db.from('gate_ticket_users').select('user_id').in('ticket_id', chunk).limit(10000),
    db.from('gate_device_passes').select('user_id').in('ticket_id', chunk).not('user_id', 'is', null).limit(10000),
  ]);
  if (seen.error) fail('读取进门记录', seen.error);
  if (passes.error) fail('读取设备通行', passes.error);
  for (const r of [...seen.data, ...passes.data]) linked.add(r.user_id);
}

const admins = await adminIds();
const everyone = allAccounts ? await allUserIds() : [];
const extra = everyone.filter((id) => !admins.has(id) && !linked.has(id));
const linkedNonAdmin = [...linked].filter((id) => !admins.has(id));

console.log(`没报废的门票：${tickets.length} 张（邀请 ${tickets.filter((t) => t.kind === 'invite').length}，管理员长期门票 ${tickets.filter((t) => t.kind === 'admin').length}）`);
console.log(`这次要报废：${targets.length} 张${keptAdmin.length ? `（保留管理员长期门票 ${keptAdmin.length} 张；要一起报废加 --include-admin）` : ''}`);
console.log(`有进门记录、会被挡在门外的非管理员账号：${linkedNonAdmin.length} 个`);
if (allAccounts) console.log(`--all-accounts：另外挡住没有进门记录的非管理员账号 ${extra.length} 个`);
console.log(`管理员账号 ${admins.size} 个：不受影响`);
console.log(`报废原因：${reason}`);

if (!execute) {
  console.log('\n只看不改。确认无误后加 --yes 执行。');
  process.exit(0);
}

let done = 0;
let blocked = 0;
for (const t of targets) {
  const { data, error } = await db.rpc('scrap_gate_ticket', { p_ticket_id: t.id, p_by: null, p_reason: reason });
  if (error) fail(`报废「${t.label || t.id}」`, error);
  if (!data?.ok) fail(`报废「${t.label || t.id}」`, new Error(data?.reason || '未知原因'));
  done += 1;
  blocked += Number(data.users || 0);
}
console.log(`\n已报废 ${done} 张门票，写入拦截 ${blocked} 条（同一账号多张门票会重复计数）。`);

if (allAccounts && extra.length) {
  for (let i = 0; i < extra.length; i += 500) {
    const rows = extra.slice(i, i + 500).map((user_id) => ({ user_id, ticket_id: null, blocked_at: new Date().toISOString(), hard: true }));
    const { error } = await db.from('gate_user_blocks').upsert(rows, { onConflict: 'user_id' });
    if (error) fail('挡住没有进门记录的账号', error);
  }
  console.log(`已挡住没有进门记录的非管理员账号 ${extra.length} 个。`);
}

// 脚本不在网站进程里，清不到网站的门票缓存：最多 30 秒后缓存过期、全部生效（后台按钮报废是立即生效）
console.log('\n网站那边最多 30 秒内全部生效。');
