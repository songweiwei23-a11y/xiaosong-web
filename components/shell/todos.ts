"use client";

import { BarChart3, Camera, ClipboardList, FileText, RefreshCw } from "lucide-react";
import { pendingMetricsWorks } from "@/lib/quick-metrics";
import { historyOpenUrl } from "@/lib/resume";
import type { SetupStep } from "@/lib/setup-progress";
import type { TodoEntry } from "@/components/kit";
import { RUNNING, taskBoard, type ShellStatus } from "./shellStatus";

/**
 * 「要你处理」（界面还原计划第七节第 1、4 条，2026-11-23 拍板）。
 *
 * 顶栏铃铛和首页「要你处理」卡用同一份：原来散在首页「待录数据」、新手引导卡、额度提醒、
 * 生成中断提示里的事，合在一处排好队。顺序就是要紧程度：
 * 发了没录数据 → 生成被打断 → 地基没打完 → 额度快用完 → 做好了没拍。
 * 纯函数：数据进、条目出，方便测试。
 */
export function buildTodos(s: ShellStatus, setup: SetupStep[], now = Date.now()): TodoEntry[] {
  const out: TodoEntry[] = [];

  for (const w of pendingMetricsWorks(s.published ?? [], now, 2)) {
    out.push({
      key: `metrics-${w.id}`, icon: BarChart3, tone: "amber",
      title: `《${w.title}》发了 ${w.days} 天，还没录数据`,
      desc: "填播放、点赞、涨粉 3 个数，选题和方向会参考真实表现",
      action: { label: "录数据", href: "/dashboard/works?group=published" },
    });
  }

  const interrupted = (s.tasks ?? []).filter((t) => !RUNNING.has(t.status));
  if (interrupted.length) {
    const board = taskBoard(interrupted[0].task_type);
    out.push({
      key: "interrupted", icon: RefreshCw, tone: "sky",
      title: `${interrupted.length} 个生成任务被打断，写到一半的内容已保住`,
      desc: `最近一个是「${board}」`,
      action: { label: "接着生成", href: historyOpenUrl({ task_type: board }) },
    });
  }

  const next = setup.find((x) => !x.done);
  if (next) {
    out.push({
      key: `setup-${next.key}`, icon: ClipboardList, tone: "violet",
      title: `新手引导：地基还差「${next.title}」`,
      desc: next.why,
      action: { label: "去完成", href: next.href },
    });
  }

  const t = s.quota?.tightest;
  if (t && (t.remaining === 0 || t.percentage >= 80)) {
    out.push({
      key: "quota", icon: FileText, tone: "rose",
      title: t.remaining === 0 ? `${t.featureName}本期额度用完了` : `${t.featureName}本期只剩 ${t.remaining} 次`,
      desc: "用完要等下个周期，或用次数包",
      action: { label: "看会员", href: "/dashboard/membership" },
    });
  }

  const toShoot = s.counts?.toShoot ?? 0;
  if (toShoot > 0) {
    out.push({
      key: "to-shoot", icon: Camera, tone: "emerald",
      title: `${toShoot} 条内容做好了还没拍`,
      desc: "拿拍摄清单开拍",
      action: { label: "去拍", href: "/dashboard/works?group=toShoot" },
    });
  }

  // 第一条用实心按钮，最要紧的那件一眼看出来
  if (out[0]?.action) out[0] = { ...out[0], action: { ...out[0].action, primary: true } };
  return out;
}
