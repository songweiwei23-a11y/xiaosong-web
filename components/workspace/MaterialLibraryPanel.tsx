"use client";

/**
 * 素材库（lib/planning-curation）：创作方向、内容规划按这里的人、货、场、人群时刻给每个方向分出发点。
 * 编导能加、改、删，或标「不要用」；改过、加过的记为「编导确认」，档案改了重新盘点也不会被覆盖。
 * 放在创作方向、内容规划、选题策划的侧栏，和「账号近况」并列；没选档案时不显示。
 */
import { useCallback, useEffect, useState } from "react";
import { Ban, Check, Loader2, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { CollapsibleSection } from "@/components/form/CollapsibleSection";
import { INPUT_CLS } from "@/components/form/controls";
import { notify } from "@/components/ui/feedback";
import { postSafely } from "@/lib/safe-post";
import { CURATION_NAME_MAX, INVENTORY_GROUPS, type InventoryGroup, type LibraryItem } from "@/lib/planning-curation";
import { ROLE_KINDS } from "@/lib/planning-roles";
import type { SeedGap } from "@/lib/planning-matrix";

interface LibraryData {
  groups: Record<InventoryGroup, LibraryItem[]>;
  gaps: SeedGap[];
  deleted: number;
  fresh: boolean;
  editable: boolean;
}

const STATUS_CLS: Record<string, string> = {
  已确认: "bg-muted text-muted-foreground",
  编导确认: "bg-primary/10 text-primary",
  待取材: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  近况: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  计划中: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
};
const STATUS_TIP: Record<string, string> = {
  已确认: "档案里有原文依据",
  编导确认: "你加的或改过的，按已确认用",
  待取材: "档案里只提到、还没细节，用时写成待实测、待整理",
  近况: "来自账号近况，这段时间刚发生的事",
  计划中: "来自账号近况，只能写成计划或待拍",
};
const GAP_LABEL: Record<string, string> = { people: "人", goods: "货", places: "场", moments: "人群时刻", total: "整体" };
const PEOPLE_KINDS = [...ROLE_KINDS, "其他"];

export function MaterialLibraryPanel({ profileId, defaultOpen = false }: { profileId?: string | null; defaultOpen?: boolean }) {
  const [data, setData] = useState<LibraryData | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<{ key: string; name: string } | null>(null);
  const [drafts, setDrafts] = useState<Partial<Record<InventoryGroup, string>>>({});
  const [peopleKind, setPeopleKind] = useState("");

  const load = useCallback(async () => {
    if (!profileId) { setData(null); return; }
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/planning-inventory?profileId=${encodeURIComponent(profileId)}`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "读取失败");
      setData(body as LibraryData);
    } catch (e) {
      setError((e as Error).message || "读取失败");
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => { void load(); }, [load]);

  if (!profileId) return null;

  const send = async (payload: Record<string, unknown>, done?: string) => {
    if (busy) return false;
    setBusy(true);
    try {
      const res = await postSafely("/api/planning-inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId, ...payload }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "保存失败");
      setData(body as LibraryData);
      if (done) notify(done);
      return true;
    } catch (e) {
      notify((e as Error).message || "保存失败", "error");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (group: InventoryGroup) => {
    const name = (drafts[group] ?? "").trim();
    if (name.length < 2) { notify("至少写两个字", "error"); return; }
    if (await send({ op: "add", group, name, kind: group === "people" && peopleKind ? peopleKind : undefined }, "加上了，之后生成方向和规划会用到")) {
      setDrafts((d) => ({ ...d, [group]: "" }));
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    if (await send({ op: "edit", key: editing.key, name: editing.name.trim() })) setEditing(null);
  };

  const total = data ? INVENTORY_GROUPS.reduce((n, g) => n + data.groups[g.key].filter((x) => !x.blocked).length, 0) : 0;
  const gapCount = data?.gaps.filter((g) => g.group !== "total").length ?? 0;
  const editable = !!data?.editable;

  return (
    <CollapsibleSection numbered={false} title={`素材库（${total}）· 方向和规划从这里取材${gapCount ? ` · 缺 ${gapCount} 类` : ""}`} defaultOpen={defaultOpen}>
      <p className="mb-2 text-[11.5px] leading-snug text-muted-foreground">
        按档案、前采和账号近况整理出的人、货、场和客人时刻。每次生成方向、规划，都从这里给每个方向分一组出发点。不对的改掉，没写到的加上，不想拍的标「不要用」。改过、加过的记为「编导确认」，档案改了重新整理也会保留。
      </p>
      {error && <p role="alert" className="mb-2 text-[12px] text-amber-600">{error} <button type="button" className="underline" onClick={() => void load()}>重试</button></p>}
      {loading && !data && <p className="mb-2 flex items-center gap-1 text-[12px] text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" />读取中</p>}
      {data && !data.fresh && (
        <p className="mb-2 text-[11.5px] leading-snug text-muted-foreground">这是按档案先拆的一版；下次生成方向或规划时会再细拆一遍，你改过、加过的都保留。</p>
      )}
      {data && !editable && <p role="status" className="mb-2 text-[12px] text-amber-600">素材库暂时只能看、不能改，生成照常。</p>}

      {data && data.gaps.length > 0 && (
        <div className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/[0.06] px-2.5 py-2 text-[12px] leading-snug">
          <div className="mb-1 font-medium text-amber-700 dark:text-amber-400">还缺这些素材</div>
          <ul className="space-y-1">
            {data.gaps.map((g, i) => (
              <li key={i}>
                <span className="text-muted-foreground">【{GAP_LABEL[g.group]}】</span>{g.need.replace(/^档案里/, "")}
                {g.gain && <span className="block text-muted-foreground">补上：{g.gain}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {data && INVENTORY_GROUPS.map((group) => {
        const items = data.groups[group.key];
        return (
          <section key={group.key} className="mb-3" aria-label={`素材库：${group.label}`}>
            <div className="mb-1 flex items-baseline gap-1.5">
              <span className="text-[12.5px] font-medium">{group.label}</span>
              <span className="text-[11px] text-muted-foreground">{group.hint}</span>
            </div>
            {items.length === 0 && <p className="mb-1 text-[11.5px] text-muted-foreground">还没有，下面加一条。</p>}
            <ul className="space-y-1">
              {items.map((item) => (
                <li key={item.key} className={`glass-panel flex items-start gap-1.5 rounded-lg px-2 py-1.5 text-[12px] ${item.blocked ? "opacity-60" : ""}`}>
                  {editing?.key === item.key ? (
                    <>
                      <input aria-label="改成" value={editing.name} maxLength={CURATION_NAME_MAX} autoFocus
                        onChange={(e) => setEditing({ key: item.key, name: e.target.value })}
                        onKeyDown={(e) => { if (e.key === "Enter") void saveEdit(); if (e.key === "Escape") setEditing(null); }}
                        className={`${INPUT_CLS} !py-1 flex-1 text-[12px]`} />
                      <button type="button" aria-label="保存修改" disabled={busy} onClick={() => void saveEdit()} className="shrink-0 text-muted-foreground hover:text-foreground"><Check className="h-3.5 w-3.5" /></button>
                      <button type="button" aria-label="取消修改" onClick={() => setEditing(null)} className="shrink-0 text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
                    </>
                  ) : (
                    <>
                      <span className={`flex-1 leading-snug ${item.blocked ? "line-through" : ""}`}>
                        {item.name}
                        {item.kind && item.kind !== "编导补充" && !item.name.includes(item.kind) && <span className="ml-1 text-[11px] text-muted-foreground">{item.kind}</span>}
                      </span>
                      <span title={STATUS_TIP[item.status]} className={`shrink-0 rounded px-1 text-[10.5px] ${STATUS_CLS[item.status] ?? STATUS_CLS["已确认"]}`}>{item.status}</span>
                      {item.blocked && <span className="shrink-0 rounded bg-foreground/10 px-1 text-[10.5px]">不要用</span>}
                      {editable && (
                        <>
                          {item.origin !== "update" && (
                            <button type="button" aria-label={`改「${item.name}」`} disabled={busy} onClick={() => setEditing({ key: item.key, name: item.name })} className="shrink-0 text-muted-foreground hover:text-foreground"><Pencil className="h-3.5 w-3.5" /></button>
                          )}
                          <button type="button" aria-label={item.blocked ? `「${item.name}」恢复使用` : `「${item.name}」标成不要用`} title={item.blocked ? "恢复使用" : "不要用"} disabled={busy}
                            onClick={() => void send({ op: "block", key: item.key, blocked: !item.blocked })}
                            className={`shrink-0 hover:text-foreground ${item.blocked ? "text-foreground" : "text-muted-foreground"}`}><Ban className="h-3.5 w-3.5" /></button>
                          {item.origin !== "update" ? (
                            <button type="button" aria-label={`删掉「${item.name}」`} disabled={busy} onClick={() => void send({ op: "delete", key: item.key })} className="shrink-0 text-muted-foreground hover:text-foreground"><Trash2 className="h-3.5 w-3.5" /></button>
                          ) : <span className="w-3.5 shrink-0" title="来自账号近况，改和删请到「账号近况」" />}
                        </>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
            {editable && (
              <div className="mt-1 flex items-center gap-1.5">
                {group.key === "people" && (
                  <select aria-label="这个人是" value={peopleKind} onChange={(e) => setPeopleKind(e.target.value)} className={`${INPUT_CLS} !w-auto !py-1 text-[12px]`}>
                    <option value="">自动归类</option>
                    {PEOPLE_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                  </select>
                )}
                <input aria-label={`加一条${group.label}`} value={drafts[group.key] ?? ""} maxLength={CURATION_NAME_MAX}
                  onChange={(e) => setDrafts((d) => ({ ...d, [group.key]: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === "Enter") void add(group.key); }}
                  placeholder={`加一条${group.label}`} className={`${INPUT_CLS} !py-1 flex-1 text-[12px]`} />
                <button type="button" aria-label={`加到${group.label}`} disabled={busy} onClick={() => void add(group.key)} className="shrink-0 rounded-lg border px-2 py-1 text-[12px] hover:bg-muted disabled:opacity-50"><Plus className="h-3.5 w-3.5" /></button>
              </div>
            )}
          </section>
        );
      })}

      {data && editable && data.deleted > 0 && (
        <button type="button" disabled={busy} onClick={() => void send({ op: "restore" }, "删掉的已恢复")} className="flex items-center gap-1 text-[11.5px] text-muted-foreground hover:text-foreground">
          <RotateCcw className="h-3 w-3" />已删 {data.deleted} 条 · 恢复
        </button>
      )}
    </CollapsibleSection>
  );
}
