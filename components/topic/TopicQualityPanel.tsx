"use client";

import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { HistoryItem } from '@/components/workspace/HistoryPanel';
import { splitTopicSections } from '@/lib/topic-library';
import { topicQualityContract, type TopicQualityAssessment } from '@/lib/topic-quality';

type Instance = {
  id: string;
  candidate_id: string;
  ordinal: number;
  title: string;
  status: 'accepted' | 'needs_confirmation' | 'blocked' | 'deleted';
  quality: TopicQualityAssessment['contract'] & { level?: string; issues?: string[] };
};

export function TopicQualityPanel({ history, currentResult }: { history: HistoryItem[]; currentResult: string }) {
  const [instances, setInstances] = useState<Instance[]>([]);
  const active = history.find((item) => item.result === currentResult);

  useEffect(() => {
    if (!active?.id) { setInstances([]); return; }
    setInstances([]);
    let cancelled = false;
    fetch(`/api/topics?historyId=${encodeURIComponent(active.id)}`, { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (!cancelled && Array.isArray(data?.topicInstances)) setInstances(data.topicInstances); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [active?.id]);

  const fallback = splitTopicSections(currentResult).map((topic, index) => {
    const contract = topicQualityContract(topic);
    return {
      title: topic.title,
      status: 'needs_confirmation' as const,
      quality: { issues: contract.question && contract.material && contract.shoot ? ['尚无逐题核对记录，请结合素材确认。'] : ['缺少完整的可拍信息，请结合素材确认。'] },
      ordinal: index + 1,
    };
  });
  const rows = instances.length ? instances.filter((item) => item.status !== 'deleted') : fallback;
  if (!rows.length) return null;

  return (
    <section className="glass-panel mt-3 rounded-2xl p-4" aria-label="选题可拍核对状态">
      <div className="mb-2 flex items-center gap-2 text-sm font-medium text-foreground">
        <Sparkles className="h-4 w-4 text-primary" />逐题可拍状态
      </div>
      <ul className="space-y-2">
        {rows.map((item) => (
          <li key={`${item.ordinal}-${item.title}`} className="rounded-xl border border-border/60 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="font-medium text-foreground">{item.title}</span>
              <span className={item.status === 'accepted' ? 'text-emerald-600' : 'text-amber-600'}>
                {item.status === 'accepted' ? '可拍核对通过' : item.status === 'blocked' ? '需要重做' : '可拍方案，待现场核实'}
              </span>
            </div>
            {!!item.quality.issues?.length && <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{item.quality.issues.join('；')}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
