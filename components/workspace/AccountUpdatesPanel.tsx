"use client";

/**
 * 账号近况（lib/account-updates）：这段时间的情况随手记一句，生成方向、规划、选题时自动带上，过期自动不再带。
 * 放在创作方向、内容规划、选题策划的侧栏；没选档案时不显示。
 */
import { useCallback, useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { CollapsibleSection } from "@/components/form/CollapsibleSection";
import { TEXTAREA_CLS, chipCls } from "@/components/form/controls";
import { notify } from "@/components/ui/feedback";
import { postSafely } from "@/lib/safe-post";
import {
  DEFAULT_UPDATE_TTL_DAYS, UPDATE_CONTENT_MAX, UPDATE_KIND_HINTS, UPDATE_KINDS, UPDATE_STATUSES, UPDATE_TTL_DAYS,
  readAccountUpdate, type AccountUpdate, type UpdateKind, type UpdateStatus,
} from "@/lib/account-updates";

const readList = (v: unknown): AccountUpdate[] => (Array.isArray(v) ? v.map(readAccountUpdate).filter((u): u is AccountUpdate => !!u) : []);
const daysLeft = (iso: string) => Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000));

export function AccountUpdatesPanel({ profileId, defaultOpen = false }: { profileId?: string | null; defaultOpen?: boolean }) {
  const [items, setItems] = useState<AccountUpdate[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [kind, setKind] = useState<UpdateKind>("上新");
  const [status, setStatus] = useState<UpdateStatus>("已发生");
  const [ttl, setTtl] = useState<number>(DEFAULT_UPDATE_TTL_DAYS);
  const [content, setContent] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!profileId) { setItems([]); return; }
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/account-updates?profileId=${encodeURIComponent(profileId)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "读取失败");
      setItems(readList(data.updates));
    } catch (e) {
      setError((e as Error).message || "读取失败");
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => { void load(); }, [load]);

  if (!profileId) return null;

  const add = async () => {
    if (saving) return;
    if (content.trim().length < 2) { notify("写一句发生了什么", "error"); return; }
    setSaving(true);
    try {
      const res = await postSafely("/api/account-updates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId, kind, status, content, ttlDays: ttl }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "保存失败");
      setItems(readList(data.updates));
      setContent("");
      notify("记下了，之后生成会带上");
    } catch (e) {
      notify((e as Error).message || "保存失败", "error");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    const res = await postSafely(`/api/account-updates?profileId=${encodeURIComponent(profileId)}&id=${encodeURIComponent(id)}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { notify(data.error || "删除失败", "error"); return; }
    setItems(readList(data.updates));
  };

  return (
    <CollapsibleSection numbered={false} title={`账号近况（${items.length}）· 这段时间的情况，生成时自动带上`} defaultOpen={defaultOpen}>
      <p className="mb-2 text-[11.5px] leading-snug text-muted-foreground">
        上了新品、在做活动、客人最近常问什么、谁有空出镜……随手记一句，方向、规划、选题会优先用上。到期自动不再带。
      </p>
      {error && <p role="alert" className="mb-2 text-[12px] text-amber-600">{error} <button type="button" className="underline" onClick={() => void load()}>重试</button></p>}
      {loading && <p className="mb-2 flex items-center gap-1 text-[12px] text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" />读取中</p>}
      {items.length > 0 && (
        <ul className="mb-2 space-y-1">
          {items.map((u) => (
            <li key={u.id} className="glass-panel flex items-start gap-2 rounded-lg px-2 py-1.5 text-[12px]">
              <span className="shrink-0 text-muted-foreground">{u.kind}·{u.status}</span>
              <span className="flex-1 leading-snug">{u.content}</span>
              <span className="shrink-0 text-[11px] text-muted-foreground">{u.expiresAt ? `${daysLeft(u.expiresAt)}天后过期` : ""}</span>
              <button type="button" aria-label="删除这条近况" onClick={() => void remove(u.id)} className="shrink-0 text-muted-foreground hover:text-foreground"><Trash2 className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="近况类别">
        {UPDATE_KINDS.map((k) => (
          <button key={k} type="button" title={UPDATE_KIND_HINTS[k]} onClick={() => setKind(k)} aria-pressed={kind === k} className={chipCls(kind === k)}>{k}</button>
        ))}
      </div>
      <textarea aria-label="近况内容" value={content} maxLength={UPDATE_CONTENT_MAX} onChange={(e) => setContent(e.target.value)} rows={2}
        className={`${TEXTAREA_CLS} mt-1.5`} placeholder={UPDATE_KIND_HINTS[kind] ? `例如：${UPDATE_KIND_HINTS[kind]}` : "这段时间发生了什么"} />
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {UPDATE_STATUSES.map((s) => (
          <button key={s} type="button" onClick={() => setStatus(s)} aria-pressed={status === s} className={chipCls(status === s)}>{s}</button>
        ))}
        <span className="mx-1 text-[11px] text-muted-foreground">有效</span>
        {UPDATE_TTL_DAYS.map((d) => (
          <button key={d} type="button" onClick={() => setTtl(d)} aria-pressed={ttl === d} className={chipCls(ttl === d)}>{d}天</button>
        ))}
        <button type="button" onClick={() => void add()} disabled={saving} className="ml-auto rounded-lg border px-3 py-1 text-[12px] hover:bg-muted disabled:opacity-50">
          {saving ? "保存中…" : "记一条"}
        </button>
      </div>
    </CollapsibleSection>
  );
}
