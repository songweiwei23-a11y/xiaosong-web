"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { historyOpenUrl } from "@/lib/resume";
import { useSetupProgress } from "@/hooks/useSetupProgress";
import { CountBadge, TodoList } from "@/components/kit";
import { RUNNING, taskBoard, useShellStatus } from "./shellStatus";
import { buildTodos } from "./todos";

/**
 * 顶栏右侧两件（界面还原阶段 2，2026-11-23）：
 * - 生成中胶囊：有生成任务在跑时显示「脚本生成生成中」+ 不定进度条。
 *   接口给不出真实百分比，所以不显示假百分比（计划第七节第 6 条，已批准偏差）。
 * - 铃铛：点开是「要你处理」浮层，和首页同一份数据；有事时右上角红点。
 */

export function GenerationChip() {
  const { tasks } = useShellStatus();
  const running = (tasks ?? []).filter((t) => RUNNING.has(t.status));
  if (!running.length) return null;
  const board = taskBoard(running[0].task_type);
  // 「脚本生成」+「中」读着顺；「选题策划」这类不以「生成」结尾的，说「选题策划 生成中」
  const label = running.length > 1 ? `${running.length} 个任务生成中` : board.endsWith("生成") ? `${board}中` : `${board} 生成中`;
  return (
    <Link
      href={historyOpenUrl({ task_type: board })}
      className="hidden h-[34px] shrink-0 items-center gap-2 rounded-full border border-border bg-card/80 px-3 text-[12.5px] text-muted-foreground transition-colors hover:border-primary/40 lg:flex"
      title="点一下回到正在生成的板块；离开页面也会接着写"
    >
      <span className="text-foreground">{label}</span>
      <span aria-hidden className="relative h-[5px] w-[60px] overflow-hidden rounded-full bg-foreground/[0.08]">
        <span className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-primary motion-safe:animate-[authSlide_1.4s_ease-in-out_infinite]" />
      </span>
    </Link>
  );
}

export function TodoBell() {
  const shell = useShellStatus();
  const { steps } = useSetupProgress();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const todos = shell.loaded ? buildTodos(shell, steps) : [];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={todos.length ? `要你处理（${todos.length}）` : "要你处理"}
        aria-expanded={open}
        className="relative flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-border bg-card/80 text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
      >
        <Bell className="h-[17px] w-[17px]" />
        {todos.length > 0 && <span aria-hidden className="absolute right-2 top-2 h-[7px] w-[7px] rounded-full border-2 border-card bg-rose-500" />}
      </button>
      {open && (
        <div role="dialog" aria-label="要你处理" className="absolute right-0 top-full z-50 mt-2 w-[400px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[20px] border border-border bg-card shadow-[0_30px_60px_-20px_rgb(20_10_60_/_0.4)]">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3.5">
            <h3 className="text-[15px] font-semibold text-foreground">要你处理</h3>
            {todos.length > 0 && <CountBadge n={todos.length} />}
            <Link href="/dashboard" onClick={() => setOpen(false)} className="ml-auto text-[11.5px] text-muted-foreground hover:text-primary">回工作台 ›</Link>
          </div>
          <div className="max-h-[420px] overflow-y-auto px-4" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setOpen(false); }}>
            <TodoList items={todos} empty={shell.loaded ? "都处理完了，歇会儿" : "正在看有什么要做…"} />
          </div>
          <div className="border-t border-border px-4 py-2.5 text-center text-[11.5px] text-muted-foreground">处理完一条就少一条，清空后红点消失</div>
        </div>
      )}
    </div>
  );
}
