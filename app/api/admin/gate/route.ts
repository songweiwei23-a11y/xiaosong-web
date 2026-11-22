import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin-auth';
import { logAdminAction, AdminActions } from '@/lib/admin-logger';
import { readJsonBody } from '@/lib/read-body';
import {
  ADMIN_MAX_DEVICES,
  createAdminTicket,
  createInviteTicket,
  gateAdminLoginEnabled,
  gateEnabled,
  hasActiveAdminTicket,
  listTickets,
  listTicketUsers,
  SCRAP_REASON_MAX,
  ScrapError,
  scrapTicket,
  setAdminLoginEnabled,
  setGateEnabled,
} from '@/lib/gate-tickets';
import { UUID_RE } from '@/lib/admin-users';
import { INVITE_CLAIM_DAYS, INVITE_MAX_DEVICES } from '@/lib/gate-ticket-format';
import { SITE_GATE_COOKIE, isHttpsRequest, siteGateCookieOptions } from '@/lib/site-gate';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

/*
 * 首页门票（第一道）的后台接口。
 * - 查看、发邀请、报废（2026-11-23 起取代撤销）、看凭门票进来的人：「邀请码管理」权限（运营也有，可以给人发邀请）。
 * - 生成管理员长期门票、开启或关闭首页拦截：「密钥管理」权限（只有管理员和开发者）。
 * 门票原文只在生成的那一次返回；操作日志只记类型、备注和数量，不记门票原文。
 */

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const n = Math.trunc(Number(raw));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export async function GET(request: Request) {
  const admin = await requireAdminPermission('manage_invitations');
  if (!admin) return NextResponse.json({ error: '无权查看首页门票' }, { status: 403, headers });
  // ?users=门票编号：凭这张门票进来过的账号
  const usersOf = new URL(request.url).searchParams.get('users');
  if (usersOf !== null) {
    if (!UUID_RE.test(usersOf)) return NextResponse.json({ error: '缺少门票编号' }, { status: 400, headers });
    try {
      return NextResponse.json({ users: await listTicketUsers(usersOf) }, { headers });
    } catch {
      return NextResponse.json({ error: '读取进门的人失败，请稍后再试' }, { status: 503, headers });
    }
  }
  try {
    const [enabled, tickets, mine, adminLogin] = await Promise.all([
      gateEnabled(),
      listTickets(),
      hasActiveAdminTicket(admin.userId),
      gateAdminLoginEnabled(),
    ]);
    return NextResponse.json({
      enabled: enabled === true,
      // 读不到开关又没有缓存：页面要明说，不能显示成「未开启」
      gateUnavailable: enabled === null,
      hasMyAdminTicket: mine,
      adminLogin,
      tickets,
    }, { headers });
  } catch {
    return NextResponse.json({ error: '读取门票失败，请稍后再试' }, { status: 503, headers });
  }
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(request);
  } catch {
    return NextResponse.json({ error: '请求格式不正确' }, { status: 400, headers });
  }
  const action = typeof body?.action === 'string' ? body.action : '';

  if (action === 'create-invite' || action === 'scrap' || action === 'revoke') {
    const admin = await requireAdminPermission('manage_invitations');
    if (!admin) return NextResponse.json({ error: '无权操作首页门票' }, { status: 403, headers });

    // 报废（2026-11-23）：任何门票都能报废，不看「可撤销」。旧的 revoke 动作也按报废处理
    if (action === 'scrap' || action === 'revoke') {
      const id = typeof body.id === 'string' ? body.id : '';
      if (!UUID_RE.test(id)) return NextResponse.json({ error: '缺少门票编号' }, { status: 400, headers });
      const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, SCRAP_REASON_MAX) : '';
      let result;
      try {
        result = await scrapTicket(id, admin.userId, reason);
      } catch (e) {
        const status = e instanceof ScrapError ? e.status : 503;
        return NextResponse.json({ error: (e as Error).message }, { status, headers });
      }
      await logAdminAction({
        admin_id: admin.userId,
        action: AdminActions.SCRAP_GATE_TICKET,
        target_type: 'system',
        target_id: id,
        details: { reason, users: result.users, already: result.already },
      });
      return NextResponse.json({ ok: true, ...result }, { headers });
    }

    const label = typeof body.label === 'string' ? body.label.trim() : '';
    if (!label || label.length > 60) {
      return NextResponse.json({ error: '请填写这张门票给谁（1–60 字），方便以后查' }, { status: 400, headers });
    }
    const claimDays = clampInt(body.claimDays, INVITE_CLAIM_DAYS.min, INVITE_CLAIM_DAYS.max, INVITE_CLAIM_DAYS.default);
    const maxDevices = clampInt(body.maxDevices, INVITE_MAX_DEVICES.min, INVITE_MAX_DEVICES.max, INVITE_MAX_DEVICES.default);
    // 能不能撤销：默认能（只有明确传 false 才是不可撤销）
    const revocable = body.revocable !== false;
    try {
      const created = await createInviteTicket({ label, claimDays, maxDevices, createdBy: admin.userId, revocable });
      await logAdminAction({
        admin_id: admin.userId,
        action: AdminActions.CREATE_GATE_TICKET,
        target_type: 'system',
        target_id: created.id,
        details: { kind: 'invite', label, claimDays, maxDevices, revocable },
      });
      return NextResponse.json({ ok: true, secret: created.secret }, { headers });
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 503, headers });
    }
  }

  if (action === 'set-admin-login') {
    const admin = await requireAdminPermission('manage_secrets');
    if (!admin) return NextResponse.json({ error: '只有管理员和开发者能改这一项' }, { status: 403, headers });
    const enabled = body.enabled;
    if (typeof enabled !== 'boolean') return NextResponse.json({ error: '请选择开启还是关闭' }, { status: 400, headers });
    try {
      await setAdminLoginEnabled(enabled, admin.userId);
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400, headers });
    }
    await logAdminAction({ admin_id: admin.userId, action: AdminActions.UPDATE_GATE_SETTING, target_type: 'system', target_id: 'site_gate_admin_login', details: { adminLogin: enabled } });
    return NextResponse.json({ ok: true, adminLogin: enabled }, { headers });
  }

  if (action === 'create-admin' || action === 'set-enabled') {
    const admin = await requireAdminPermission('manage_secrets');
    if (!admin) return NextResponse.json({ error: '只有管理员和开发者能改这一项' }, { status: 403, headers });

    if (action === 'create-admin') {
      try {
        const created = await createAdminTicket(admin.userId);
        await logAdminAction({
          admin_id: admin.userId,
          action: AdminActions.CREATE_GATE_TICKET,
          target_type: 'system',
          target_id: created.id,
          details: { kind: 'admin', maxDevices: ADMIN_MAX_DEVICES },
        });
        const res = NextResponse.json({ ok: true, secret: created.secret }, { headers });
        // 旧的管理员门票作废了，当前这台浏览器换上新的通行，不被挡在外面
        if (created.devicePass) res.cookies.set(SITE_GATE_COOKIE, created.devicePass, siteGateCookieOptions(isHttpsRequest(request)));
        return res;
      } catch (e) {
        return NextResponse.json({ error: (e as Error).message }, { status: 503, headers });
      }
    }

    const enabled = body.enabled;
    if (typeof enabled !== 'boolean') return NextResponse.json({ error: '请选择开启还是关闭' }, { status: 400, headers });
    try {
      const devicePass = await setGateEnabled(enabled, admin.userId);
      await logAdminAction({ admin_id: admin.userId, action: AdminActions.UPDATE_GATE_SETTING, target_type: 'system', target_id: 'site_gate', details: { enabled } });
      const res = NextResponse.json({ ok: true, enabled }, { headers });
      if (devicePass) res.cookies.set(SITE_GATE_COOKIE, devicePass, siteGateCookieOptions(isHttpsRequest(request)));
      return res;
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400, headers });
    }
  }

  return NextResponse.json({ error: '未知操作' }, { status: 400, headers });
}
