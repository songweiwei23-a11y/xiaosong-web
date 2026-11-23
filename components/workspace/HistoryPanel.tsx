"use client";

import { useEffect, useState } from "react";
import { HISTORY_ANCHOR, OPEN_HISTORY_EVENT, useRegisterHistory } from "./workspaceContext";
import { History, MessageCircle, Trash2, ChevronDown, Type, Clock } from "lucide-react";
import {
  extractTitle,
  splitQualityReport,
  resultStats,
  formatDuration,
  formatRelativeTime,
  parseQualitySummary,
} from "@/lib/script-result-utils";

/**
 * 工作区通用的历史记录列表。
 *
 * 各页原先的做法是「展示去掉格式后的前 80 字」，几条记录看上去几乎一样，
 * 认不出谁是谁；点进去也只能继续对话，没有把旧内容调回结果区的入口。
 *
 * 这里每条给出可辨识的标题、相对时间、字数与口播时长（可关），点击整条
 * 即载入结果区；操作按钮悬停或键盘聚焦时才出现，平时不干扰阅读。
 */

export interface HistoryItem {
  id: string;
  result: string;
  created_at: string;
  /** 属于哪个作品。点历史调回来时要一起接上，否则接着做出来的内容挂不回去 */
  work_id?: string | null;
  /** 当时的输入（主题、打法等），调回来时用来把表单也填上 */
  input_data?: Record<string, any> | null;
}

const COLLAPSED_COUNT = 4;

export function HistoryPanel({
  items,
  title = "历史记录",
  activeId,
  showStats = true,
  showQuality = false,
  onLoad,
  onContinue,
  onDelete,
}: {
  items: HistoryItem[];
  title?: string;
  activeId?: string | null;
  showStats?: boolean;
  /** 质量分是脚本页独有的，其余页面关掉 */
  showQuality?: boolean;
  onLoad: (item: HistoryItem) => void;
  onContinue?: (item: HistoryItem) => void;
  onDelete: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  // 页头横幅上的「历史 · n」按钮（2026-11-23 阶段 4）：登记标题和条数；按钮点了就展开全部
  useRegisterHistory(items.length ? { title, count: items.length } : null);
  useEffect(() => {
    const open = () => setExpanded(true);
    window.addEventListener(OPEN_HISTORY_EVENT, open);
    return () => window.removeEventListener(OPEN_HISTORY_EVENT, open);
  }, []);

  if (items.length === 0) return null;

  // 默认只露 4 条：历史动辄几十条，全铺出来会把结果区挤到屏幕外
  const shown = expanded ? items : items.slice(0, COLLAPSED_COUNT);
  const rest = items.length - shown.length;

  return (
    <section id={HISTORY_ANCHOR} className="glass-panel scroll-mt-4 rounded-[20px] p-4 sm:p-5">
      <div className="mb-3 flex items-center gap-2">
        <History className="h-4 w-4 text-muted-foreground" />
        <h3 className="text-[13px] font-medium text-foreground">{title}</h3>
        <span className="text-[11px] text-muted-foreground">{items.length}</span>
      </div>

      <div className="space-y-1.5">
        {shown.map((item) => (
          <HistoryRow
            key={item.id}
            item={item}
            active={item.id === activeId}
            showStats={showStats}
            showQuality={showQuality}
            onLoad={() => onLoad(item)}
            onContinue={onContinue ? () => onContinue(item) : undefined}
            onDelete={() => onDelete(item.id)}
          />
        ))}
      </div>

      {rest > 0 && (
        <button
          onClick={() => setExpanded(true)}
          className="mt-2.5 flex w-full items-center justify-center gap-1 rounded-xl py-2 text-[12px] text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground"
        >
          展开其余 {rest} 条
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      )}
      {expanded && items.length > COLLAPSED_COUNT && (
        <button
          onClick={() => setExpanded(false)}
          className="mt-2.5 flex w-full items-center justify-center gap-1 rounded-xl py-2 text-[12px] text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground"
        >
          收起
          <ChevronDown className="h-3.5 w-3.5 rotate-180" />
        </button>
      )}
    </section>
  );
}

function HistoryRow({
  item,
  active,
  showStats,
  showQuality,
  onLoad,
  onContinue,
  onDelete,
}: {
  item: HistoryItem;
  active: boolean;
  showStats: boolean;
  showQuality: boolean;
  onLoad: () => void;
  onContinue?: () => void;
  onDelete: () => void;
}) {
  const { body, report } = splitQualityReport(item.result || "");
  const title = extractTitle(body);
  const stats = resultStats(body);
  const quality = parseQualitySummary(report);

  return (
    // 整行可点击。用 div + role 而非 button：内部还嵌着操作按钮，
    // button 套 button 是非法结构，浏览器会把内层按钮的点击行为弄乱。
    <div
      role="button"
      tabIndex={0}
      onClick={onLoad}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onLoad();
        }
      }}
      aria-label={`载入：${title}`}
      className={`group cursor-pointer rounded-xl border p-3 transition-colors ${
        active
          ? "border-primary/50 bg-primary/[0.08]"
          : "border-transparent hover:border-border hover:bg-foreground/[0.04]"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-foreground">{title}</p>

          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-muted-foreground">
            {/* 相对时间在服务端与客户端必然算出不同的值，以客户端为准 */}
            <span suppressHydrationWarning>{formatRelativeTime(item.created_at)}</span>
            {showStats && stats.spokenChars > 0 && (
              <>
                <span className="flex items-center gap-0.5">
                  <Type className="h-3 w-3" />
                  {stats.spokenChars}
                </span>
                <span className="flex items-center gap-0.5">
                  <Clock className="h-3 w-3" />
                  {formatDuration(stats.seconds)}
                </span>
              </>
            )}
            {/* 2026-10-05：不再显示「9.0 分」，只说结构要素齐不齐（分数没校准过，给人的可信感太强） */}
            {showQuality && (quality.structure || quality.score !== null) && (
              <span className={quality.passed ? "text-emerald-500" : "text-amber-500"}>
                {quality.passed ? "结构齐全" : "结构待补"}
              </span>
            )}
          </div>
        </div>

        {/* 悬停或键盘聚焦时才显形：平时露着会让列表显得吵，
            但纯键盘用户必须能看到焦点所在 */}
        <div className="flex shrink-0 gap-0.5 [@media(hover:hover)]:opacity-0 transition-opacity focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100">
          {onContinue && (
            <IconButton
              label="继续对话"
              onClick={(e) => {
                e.stopPropagation();
                onContinue();
              }}
            >
              <MessageCircle className="h-3.5 w-3.5" />
            </IconButton>
          )}
          <IconButton
            label="删除"
            danger
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </IconButton>
        </div>
      </div>
    </div>
  );
}

function IconButton({
  label,
  danger,
  onClick,
  children,
}: {
  label: string;
  danger?: boolean;
  onClick: (e: React.MouseEvent) => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`rounded-lg p-1.5 transition-colors ${
        danger
          ? "text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          : "text-muted-foreground hover:bg-primary/10 hover:text-primary"
      }`}
    >
      {children}
    </button>
  );
}
