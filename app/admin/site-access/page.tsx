"use client";

import { Fragment, useEffect, useState, useSyncExternalStore } from "react";
import { Copy, ShieldCheck } from "lucide-react";
import { INPUT_CLS } from "@/components/form/controls";
import { AdminPage, AdminPanelHint, Badge, Button, Dialog, Panel } from "@/components/admin/kit";
import { INVITE_CLAIM_DAYS, INVITE_MAX_DEVICES } from "@/lib/gate-ticket-format";

/*
 * 首页门票（第一道）。没有门票的人连首页都看不到。
 * - 管理员：先生成自己的长期门票，用它在任何设备上直接进门；再开启拦截。
 * - 发邀请：给某个人发一张门票（邀请链接），有进门期限和设备数上限。
 * - 报废（2026-11-23）：任何门票都能报废。报废后链接作废，凭它进来的人（含已登录、用过的，管理员除外）立即被挡回门票页。
 * 门票原文只在生成的那一刻显示一次，之后列表里只有备注和状态。
 */

interface TicketRow {
  id: string;
  kind: "invite" | "admin";
  label: string;
  created_at: string;
  claim_until: string | null;
  max_devices: number;
  devices_used: number;
  revoked_at: string | null;
  /** 报废时间、原因（2026-11-23） */
  scrapped_at: string | null;
  scrap_reason: string | null;
  /** 凭这张门票进来过的账号数 */
  users: number;
  status: "active" | "scrapped" | "revoked" | "expired" | "full";
}

interface TicketUser {
  user_id: string;
  email: string | null;
  first_seen_at: string | null;
  last_seen_at: string | null;
  admin: boolean;
  blocked: boolean;
}

interface GateState {
  enabled: boolean;
  gateUnavailable: boolean;
  hasMyAdminTicket: boolean;
  adminLogin: boolean;
  tickets: TicketRow[];
}

interface Issued {
  title: string;
  link: string;
}

const STATUS_TEXT: Record<TicketRow["status"], string> = {
  active: "可用",
  scrapped: "已报废",
  revoked: "已撤销",
  expired: "已过进门期限",
  full: "设备已用完",
};

const TIME = (iso: string | null) => (iso ? new Date(iso).toLocaleString("zh-CN") : "—");

export default function GatePage() {
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
  const [state, setState] = useState<GateState | null>(null);
  const [issued, setIssued] = useState<Issued | null>(null);
  const [label, setLabel] = useState("");
  const [claimDays, setClaimDays] = useState<number>(INVITE_CLAIM_DAYS.default);
  const [maxDevices, setMaxDevices] = useState<number>(INVITE_MAX_DEVICES.default);
  /** 展开看「进来的人」的门票，以及读到的名单（undefined = 读取中） */
  const [openUsers, setOpenUsers] = useState<string | null>(null);
  const [ticketUsers, setTicketUsers] = useState<Record<string, TicketUser[] | undefined>>({});
  /** 正在确认报废的门票和填的原因 */
  const [scrapping, setScrapping] = useState<TicketRow | null>(null);
  const [scrapReason, setScrapReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");

  const load = async () => {
    const r = await fetch("/api/admin/gate");
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "读取失败");
    setState(d);
  };

  useEffect(() => {
    fetch("/api/admin/gate")
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "读取失败");
        setState(d);
      })
      .catch((e) => setError((e as Error).message));
  }, []);

  /** 统一的操作入口：成功后刷新列表；返回接口给的数据（比如新门票原文） */
  const act = async (key: string, body: Record<string, unknown>, done: string) => {
    setBusy(key);
    setError("");
    setNotice("");
    try {
      const r = await fetch("/api/admin/gate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "操作失败");
      await load();
      setNotice(done);
      return d as { secret?: string };
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy("");
    }
  };

  const createAdmin = async () => {
    const d = await act("admin", { action: "create-admin" }, "已生成你的管理员门票。旧的管理员门票已作废；当前这台电脑已自动保留通过。");
    if (d?.secret) setIssued({ title: "你的管理员门票（在别的设备上打开这条链接即可进门）", link: `${origin}/?invite=${d.secret}` });
  };

  const createInvite = async () => {
    const d = await act(
      "invite",
      { action: "create-invite", label: label.trim(), claimDays, maxDevices },
      "门票已生成，把下面的链接发给对方。",
    );
    if (d?.secret) {
      setIssued({ title: `给「${label.trim()}」的邀请链接`, link: `${origin}/?invite=${d.secret}` });
      setLabel("");
    }
  };

  const setAdminLogin = (enabled: boolean) =>
    act(
      "admin-login",
      { action: "set-admin-login", enabled },
      enabled ? "应急登录已开启：门票丢了的管理员可以在提示页用邮箱、密码和验证器码进入。" : "应急登录已关闭。",
    );

  const setEnabled = (enabled: boolean) =>
    act("enabled", { action: "set-enabled", enabled }, enabled ? "首页拦截已开启。" : "首页拦截已关闭，所有人都能看首页。");

  const loadUsers = async (id: string) => {
    setTicketUsers((m) => ({ ...m, [id]: undefined }));
    try {
      const r = await fetch(`/api/admin/gate?users=${encodeURIComponent(id)}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "读取失败");
      setTicketUsers((m) => ({ ...m, [id]: d.users as TicketUser[] }));
    } catch (e) {
      setError((e as Error).message);
      setTicketUsers((m) => ({ ...m, [id]: [] }));
    }
  };

  const toggleUsers = (id: string) => {
    if (openUsers === id) {
      setOpenUsers(null);
      return;
    }
    setOpenUsers(id);
    void loadUsers(id);
  };

  /** 报废：先填原因（可不填），再确认。任何门票都能报废，报废后凭它进来的人（管理员除外）立即被挡回门票页 */
  const confirmScrap = async () => {
    const t = scrapping;
    if (!t) return;
    const d = (await act(`scrap-${t.id}`, { action: "scrap", id: t.id, reason: scrapReason.trim() }, "门票已报废。")) as
      | { users?: number }
      | null;
    if (d) {
      setScrapping(null);
      setNotice(`门票已报废，${d.users ? `${d.users} 个账号` : "凭它进来的人"}已被挡在门外（管理员除外）。`);
      if (openUsers === t.id) void loadUsers(t.id);
    }
  };

  const copy = (text: string, done: string) => {
    void navigator.clipboard.writeText(text).then(() => setNotice(done), () => setError("复制失败，请手动选中复制"));
  };

  return (
    <AdminPage title="首页门票" subtitle="没有门票的人，连首页都看不到。管理员发门票，普通用户凭门票进门后才能注册、登录">
      <div className="mx-auto max-w-3xl space-y-5">
        {state?.gateUnavailable && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-[12.5px] text-rose-400">
            读取不到首页拦截的设置，目前按「关门」处理。请检查数据库连接后刷新。
          </div>
        )}

        <Panel>
          <div className="flex flex-wrap items-center gap-3 text-[13px]">
            {state?.enabled ? <Badge tone="ok">默认开启</Badge> : <Badge tone="warn">未开启</Badge>}
            <span className="text-muted-foreground">
              {state?.enabled
                ? "没有门票的人看不到首页。管理员在任何设备上凭自己的管理员门票直接进入。"
                : state?.hasMyAdminTicket
                  ? "已被手动关闭（应急）。重新开启后，没有门票的人又会被拦下。"
                  : "还没有开启。生成你的管理员门票后，首页拦截会自动开启。"}
            </span>
            <div className="ml-auto">
              {state?.enabled ? (
                <Button onClick={() => void setEnabled(false)} busy={busy === "enabled"}>关闭拦截（应急用）</Button>
              ) : state?.hasMyAdminTicket ? (
                <Button variant="primary" onClick={() => void setEnabled(true)} busy={busy === "enabled"}>
                  开启拦截
                </Button>
              ) : null}
            </div>
          </div>
        </Panel>

        <Panel>
          <div className="flex flex-wrap items-center gap-3 text-[13px]">
            {state?.adminLogin ? <Badge tone="warn">应急登录已开启</Badge> : <Badge tone="neutral">应急登录已关闭</Badge>}
            <span className="text-muted-foreground">
              门票丢了的管理员，可以在提示页只用邮箱和密码进入（不需要验证器）。只对管理员账号开放，每次成功都写入操作日志。
              注意：开启期间，任何人只要知道某个管理员的邮箱和密码，就能进入首页。平时建议关闭。
            </span>
            <div className="ml-auto">
              {state?.adminLogin ? (
                <Button onClick={() => void setAdminLogin(false)} busy={busy === "admin-login"}>关闭应急登录</Button>
              ) : (
                <Button onClick={() => void setAdminLogin(true)} busy={busy === "admin-login"}>开启应急登录</Button>
              )}
            </div>
          </div>
        </Panel>

        <Panel>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <ShieldCheck className="h-4 w-4 text-primary" />
              <span className="font-medium">我的管理员门票</span>
              {state?.hasMyAdminTicket ? <Badge tone="ok">已有</Badge> : <Badge tone="warn">还没有</Badge>}
            </div>
            <AdminPanelHint>
              管理员在任何设备上都能凭它进门，不用先登录。重新生成会让旧门票立即作废，所有用旧门票的设备都要换新的。
            </AdminPanelHint>
            <Button onClick={() => void createAdmin()} busy={busy === "admin"}>
              {state?.hasMyAdminTicket ? "重新生成（旧门票作废）" : "生成我的管理员门票"}
            </Button>
          </div>
        </Panel>

        <Panel>
          <div className="space-y-4">
            <span className="text-[13px] font-medium">发邀请门票</span>
            <label className="block">
              <span className="mb-1.5 block text-[12px] text-muted-foreground">给谁（备注，必填）</span>
              <input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                maxLength={60}
                placeholder="例如：王老板 / 第二期内测"
                className={INPUT_CLS}
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-[12px] text-muted-foreground">进门期限（天）</span>
                <input
                  type="number"
                  min={INVITE_CLAIM_DAYS.min}
                  max={INVITE_CLAIM_DAYS.max}
                  value={claimDays}
                  onChange={(e) => setClaimDays(Number(e.target.value))}
                  className={INPUT_CLS}
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12px] text-muted-foreground">可用设备数</span>
                <input
                  type="number"
                  min={INVITE_MAX_DEVICES.min}
                  max={INVITE_MAX_DEVICES.max}
                  value={maxDevices}
                  onChange={(e) => setMaxDevices(Number(e.target.value))}
                  className={INPUT_CLS}
                />
              </label>
            </div>
            <AdminPanelHint>
              进门期限：门票发出后多久内能用来进门。发出去的门票随时可以在下面的列表里报废：报废后凭它进来的人立即被挡回门票页。
            </AdminPanelHint>
            <Button variant="primary" onClick={() => void createInvite()} disabled={!label.trim()} busy={busy === "invite"}>
              生成邀请链接
            </Button>
          </div>
        </Panel>

        {issued && (
          <Panel>
            <div className="space-y-2">
              <span className="text-[13px] font-medium">{issued.title}</span>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg bg-muted/40 px-3 py-2 font-mono text-[12px]">{issued.link}</code>
                <Button onClick={() => copy(issued.link, "链接已复制")}>
                  <Copy className="h-3.5 w-3.5" />
                  复制
                </Button>
              </div>
              <AdminPanelHint>这条链接只显示这一次，关掉后就找不回来了。忘了就报废这张门票，重新生成一张。</AdminPanelHint>
            </div>
          </Panel>
        )}

        {notice && <p role="status" className="text-[12.5px] text-emerald-400">{notice}</p>}
        {error && <p role="alert" className="text-[12.5px] text-rose-400">{error}</p>}

        <Panel>
          <div className="mb-3 text-[13px] font-medium">门票列表（最近 200 张）</div>
          {!state ? (
            <p className="text-[12.5px] text-muted-foreground">读取中…</p>
          ) : state.tickets.length === 0 ? (
            <p className="text-[12.5px] text-muted-foreground">还没有门票。</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[12.5px]">
                <thead className="text-[11.5px] text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3 font-normal">备注</th>
                    <th className="py-2 pr-3 font-normal">类型</th>
                    <th className="py-2 pr-3 font-normal">状态</th>
                    <th className="py-2 pr-3 font-normal">设备</th>
                    <th className="py-2 pr-3 font-normal">进来的人</th>
                    <th className="py-2 pr-3 font-normal">进门截止</th>
                    <th className="py-2 pr-3 font-normal">发出</th>
                    <th className="py-2 font-normal" />
                  </tr>
                </thead>
                <tbody>
                  {state.tickets.map((t) => (
                    <Fragment key={t.id}>
                      <tr className="border-t border-border/60">
                        <td className="py-2 pr-3">{t.label || "—"}</td>
                        <td className="py-2 pr-3">{t.kind === "admin" ? "管理员门票" : "邀请"}</td>
                        <td className="py-2 pr-3">
                          {t.status === "scrapped" ? (
                            <span title={t.scrap_reason ? `原因：${t.scrap_reason}` : undefined}>
                              <Badge tone="warn">已报废</Badge>
                              <span className="ml-1 text-[11.5px] text-muted-foreground">{TIME(t.scrapped_at)}</span>
                            </span>
                          ) : (
                            STATUS_TEXT[t.status]
                          )}
                        </td>
                        <td className="py-2 pr-3">{t.devices_used} / {t.max_devices}</td>
                        <td className="py-2 pr-3">
                          <button
                            type="button"
                            onClick={() => toggleUsers(t.id)}
                            className="text-primary underline-offset-2 hover:underline"
                            aria-expanded={openUsers === t.id}
                          >
                            {t.users} 人{openUsers === t.id ? "（收起）" : ""}
                          </button>
                        </td>
                        <td className="py-2 pr-3">{t.kind === "admin" ? "—" : TIME(t.claim_until)}</td>
                        <td className="py-2 pr-3">{TIME(t.created_at)}</td>
                        <td className="py-2 text-right">
                          {t.status !== "scrapped" && (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => {
                                setScrapReason("");
                                setScrapping(t);
                              }}
                              busy={busy === `scrap-${t.id}`}
                            >
                              报废
                            </Button>
                          )}
                        </td>
                      </tr>
                      {openUsers === t.id && (
                        <tr className="bg-muted/20">
                          <td colSpan={8} className="px-3 py-2">
                            {t.scrap_reason && <p className="mb-1.5 text-[12px] text-muted-foreground">报废原因：{t.scrap_reason}</p>}
                            {ticketUsers[t.id] === undefined ? (
                              <p className="text-[12px] text-muted-foreground">读取中…</p>
                            ) : ticketUsers[t.id]!.length === 0 ? (
                              <p className="text-[12px] text-muted-foreground">
                                还没有记录到凭这张门票进来的账号（只有用这张门票进门、并在那台设备上登录过的账号才会记下）。
                              </p>
                            ) : (
                              <ul className="space-y-1 text-[12px]">
                                {ticketUsers[t.id]!.map((u) => (
                                  <li key={u.user_id} className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono">{u.email || u.user_id}</span>
                                    {u.admin && <Badge tone="neutral">管理员</Badge>}
                                    {u.blocked && <Badge tone="warn">已挡在门外</Badge>}
                                    <span className="text-muted-foreground">
                                      首次 {TIME(u.first_seen_at)} · 最近 {TIME(u.last_seen_at)}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      <Dialog
        open={!!scrapping}
        onClose={() => setScrapping(null)}
        title={`报废「${scrapping?.label || "这张门票"}」`}
        busy={!!busy}
        footer={
          <>
            <Button onClick={() => setScrapping(null)} disabled={!!busy}>取消</Button>
            <Button variant="danger" onClick={() => void confirmScrap()} busy={busy === `scrap-${scrapping?.id}`}>
              确认报废
            </Button>
          </>
        }
      >
        <ul className="list-disc space-y-1 pl-5">
          <li>这条门票链接立即作废，新的人不能再用它进门；</li>
          <li>
            {scrapping && scrapping.users > 0 ? `凭它进来过的 ${scrapping.users} 个账号` : "凭它进来的人"}
            （包括已经登录、用过开物的）下一次打开页面就被挡回门票页，接口也会拒绝；
          </li>
          <li>管理员账号不受影响。</li>
        </ul>
        <p className="text-muted-foreground">报废不能撤回。被挡的人要继续用，只能重新发一张门票给他。</p>
        <label className="block">
          <span className="mb-1.5 block text-[12px] text-muted-foreground">原因（可不填，记在门票和操作日志里）</span>
          <input
            value={scrapReason}
            onChange={(e) => setScrapReason(e.target.value)}
            maxLength={200}
            placeholder="例如：违规外传 / 泄露机密"
            className={INPUT_CLS}
          />
        </label>
      </Dialog>
    </AdminPage>
  );
}
