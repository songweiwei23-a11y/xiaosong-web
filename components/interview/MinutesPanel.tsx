"use client";

import { useState } from "react";
import { ChevronDown, Copy } from "lucide-react";
import { notify } from "@/components/ui/feedback";
import { minutesItemCount, renderMinutes, type InterviewMinutes } from "@/lib/interview-minutes";

/**
 * 前采纪要（2026-11-22）：录音转写清洗、按话题整理后的纪要。档案字段就是从它提取的，
 * 编导可以对照着看、复制出去用；原话对不上原文的条目标「待核对」。
 */
export function MinutesPanel({ minutes }: { minutes: InterviewMinutes }) {
  const [open, setOpen] = useState(true);
  const total = minutesItemCount(minutes);
  const unverified = minutes.sections.reduce((n, s) => n + s.items.filter((i) => i.unverified).length, 0);
  const who = Object.entries(minutes.speakers).map(([k, v]) => `${k}＝${v}`).join("，");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(renderMinutes(minutes));
      notify("前采纪要已复制", "success");
    } catch {
      notify("复制失败，请手动选中复制", "error");
    }
  };

  return (
    <section className="glass-panel rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex items-center gap-1.5 text-left">
          <h3 className="text-[15px] font-semibold text-foreground">前采纪要</h3>
          <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        <button type="button" onClick={copy} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] text-muted-foreground hover:bg-foreground/5 hover:text-foreground">
          <Copy className="h-3.5 w-3.5" /> 复制纪要
        </button>
      </div>
      <p className="mt-1 text-[12.5px] text-muted-foreground">
        已按话题整理 {total} 条{minutes.segments > 1 ? `（录音较长，分 ${minutes.segments} 段整理后合并）` : ""}
        {unverified ? `，其中 ${unverified} 条的原话在原文里没对上，标了「待核对」` : ""}。下面的档案字段就是从这份纪要里提取的；勾选下方「把前采原文和前采纪要也存进档案」时，纪要会一起存进档案。
        {who && <span className="mt-0.5 block">说话人：{who}</span>}
      </p>
      {open && (
        <div className="mt-3 space-y-4">
          {minutes.sections.filter((s) => s.items.length).map((s) => (
            <div key={s.key}>
              <h4 className="text-[13.5px] font-medium text-foreground">{s.title}</h4>
              <ul className="mt-1.5 space-y-1.5">
                {s.items.map((item, i) => (
                  <li key={i} className="text-[13px] leading-relaxed text-foreground">
                    <span>· {item.text}</span>
                    {item.quote && <span className="ml-1 text-muted-foreground">（原话：「{item.quote}」）</span>}
                    {item.unverified && <span className="ml-1.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] text-amber-700 dark:text-amber-400">待核对</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
