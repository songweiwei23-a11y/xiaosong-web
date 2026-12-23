/**
 * 素材盘点可视化组件
 *
 * 【功能】
 * 实时显示用户档案的素材状况：
 * - 人物、货品、场景、人群时刻的数量
 * - 素材缺口智能提示
 * - 一键跳转到档案编辑
 *
 * 【使用场景】
 * - 规划页面：显示"能出多少个方向"
 * - 方向页面：显示"哪些素材不足"
 * - 选题页面：显示"为什么出不来好选题"
 */

'use client';

import { useState, useMemo } from 'react';
import { ChevronDown, ChevronUp, Plus, AlertCircle } from 'lucide-react';
import Link from 'next/link';
import type { MaterialStats, FallbackLevel } from '@/lib/material-fallback';
import { determineFallbackLevel, getFallbackHint } from '@/lib/material-fallback';

export interface MaterialInventoryPanelProps {
  /** 素材统计 */
  stats: MaterialStats;
  /** 是否可折叠（默认 true） */
  collapsible?: boolean;
  /** 默认是否展开（默认 false） */
  defaultExpanded?: boolean;
  /** 档案 ID（用于跳转） */
  profileId?: string;
  /** 是否显示详细信息（默认 true） */
  showDetails?: boolean;
}

/**
 * 素材库面板
 */
export function MaterialInventoryPanel({
  stats,
  collapsible = true,
  defaultExpanded = false,
  profileId,
  showDetails = true,
}: MaterialInventoryPanelProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  // 计算兜底级别和提示
  const level = useMemo(() => determineFallbackLevel(stats), [stats]);
  const hint = useMemo(() => getFallbackHint(level, stats), [level, stats]);

  // 状态颜色
  const levelColors: Record<FallbackLevel, string> = {
    full: 'text-green-600 bg-green-50',
    partial: 'text-yellow-600 bg-yellow-50',
    minimal: 'text-red-600 bg-red-50',
  };

  const levelLabels: Record<FallbackLevel, string> = {
    full: '✅ 素材充足',
    partial: '⚠️ 素材部分充足',
    minimal: '❌ 素材较少',
  };

  // 计算人物总数
  const peopleCount = Object.values(stats.people).reduce((sum, count) => sum + count, 0);

  return (
    <div className="glass-panel rounded-xl border p-4">
      {/* 标题栏 */}
      <div
        className={`flex items-center justify-between ${collapsible ? 'cursor-pointer' : ''}`}
        onClick={() => collapsible && setExpanded(!expanded)}
      >
        <div className="flex items-center gap-2">
          <div className="text-sm font-medium text-foreground">📦 素材库状态</div>
          <div className={`px-2 py-0.5 rounded text-xs font-medium ${levelColors[level]}`}>
            {levelLabels[level]}
          </div>
        </div>

        {collapsible && (
          <button type="button" className="text-muted-foreground hover:text-foreground">
            {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        )}
      </div>

      {/* 快速概览（始终显示） */}
      <div className="mt-3 grid grid-cols-4 gap-2">
        <StatCard label="人物" count={peopleCount} target={10} />
        <StatCard label="货品" count={stats.goods} target={5} />
        <StatCard label="场景" count={stats.places} target={3} />
        <StatCard label="时刻" count={stats.moments} target={5} />
      </div>

      {/* 详细信息（可折叠） */}
      {expanded && showDetails && (
        <div className="mt-4 space-y-3">
          {/* 状态说明 */}
          <div className="text-sm text-muted-foreground">{hint.message}</div>

          {/* 素材缺口 */}
          {hint.suggestions.length > 0 && (
            <div className="space-y-2">
              <div className="text-sm font-medium text-foreground">素材缺口</div>
              <div className="space-y-1">
                {hint.suggestions.map((suggestion, i) => (
                  <div key={i} className="text-sm text-muted-foreground flex items-start gap-2">
                    <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
                    <span>{suggestion}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 人物细分 */}
          {peopleCount > 0 && Object.keys(stats.people).length > 0 && (
            <div className="space-y-2">
              <div className="text-sm font-medium text-foreground">人物分类</div>
              <div className="grid grid-cols-2 gap-2">
                {Object.entries(stats.people).map(([kind, count]) => (
                  <div key={kind} className="text-sm text-muted-foreground">
                    {kind}: {count}个
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 操作按钮 */}
          {profileId && (
            <div className="pt-2 border-t">
              <Link
                href={`/dashboard/profile?id=${profileId}`}
                className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
              >
                <Plus size={14} />
                <span>补充素材</span>
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * 单项统计卡片
 */
function StatCard({ label, count, target }: { label: string; count: number; target: number }) {
  const percentage = Math.min(100, (count / target) * 100);
  const isEnough = count >= target;

  return (
    <div className="glass-interactive rounded-lg border p-2">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-lg font-semibold ${isEnough ? 'text-green-600' : 'text-muted-foreground'}`}>
        {count}
      </div>
      <div className="mt-1 h-1 bg-muted rounded-full overflow-hidden">
        <div
          className={`h-full ${isEnough ? 'bg-green-500' : 'bg-yellow-500'}`}
          style={{ width: `${percentage}%` }}
        />
      </div>
      <div className="text-[10px] text-muted-foreground mt-0.5">
        {isEnough ? '充足' : `建议 ≥${target}`}
      </div>
    </div>
  );
}

/**
 * 紧凑版素材库指示器（用于标题栏等位置）
 */
export function MaterialInventoryIndicator({
  stats,
  onClick,
}: {
  stats: MaterialStats;
  onClick?: () => void;
}) {
  const level = useMemo(() => determineFallbackLevel(stats), [stats]);

  const levelColors: Record<FallbackLevel, string> = {
    full: 'text-green-600',
    partial: 'text-yellow-600',
    minimal: 'text-red-600',
  };

  const levelIcons: Record<FallbackLevel, string> = {
    full: '✅',
    partial: '⚠️',
    minimal: '❌',
  };

  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
    >
      <span className={levelColors[level]}>{levelIcons[level]}</span>
      <span>素材库</span>
      <span className="text-xs">({stats.total})</span>
    </button>
  );
}

/**
 * 素材库悬浮提示（用于快速查看状态）
 */
export function MaterialInventoryTooltip({ stats }: { stats: MaterialStats }) {
  const level = useMemo(() => determineFallbackLevel(stats), [stats]);
  const hint = useMemo(() => getFallbackHint(level, stats), [level, stats]);
  const peopleCount = Object.values(stats.people).reduce((sum, count) => sum + count, 0);

  return (
    <div className="p-3 space-y-2 text-sm">
      <div className="font-medium">{hint.message}</div>
      <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
        <div>人物: {peopleCount}</div>
        <div>货品: {stats.goods}</div>
        <div>场景: {stats.places}</div>
        <div>时刻: {stats.moments}</div>
      </div>
      {hint.suggestions.length > 0 && (
        <div className="pt-2 border-t text-xs text-muted-foreground">
          {hint.suggestions[0]}
        </div>
      )}
    </div>
  );
}
