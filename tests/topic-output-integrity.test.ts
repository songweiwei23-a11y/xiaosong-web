import { describe, expect, it } from 'vitest';
import { stripTopicQualityMetadata } from '@/lib/topic-quality';
import { countTopicsIn, completeBatch } from '@/lib/topic-batch';

const topic = (n: number, title: string) => `## 选题${n}：${title}\n**爆款元素**：人群｜可拍看点\n**核心问题与观众价值**：观众想知道什么\n**取材与内容推进**：现场采访并记录\n**脚本结构**：提出问题再记录答案`;

describe('选题交付正文保护', () => {
  it('剥离旧内部质量注释，不改变用户栏目正文', () => {
    const input = `${topic(1, '原题')}\n<!-- kaiwu-topic-quality:{"candidateId":"c-01","question":"内部数据"} -->`;
    const output = stripTopicQualityMetadata(input);
    expect(output).toContain('原题');
    expect(output).toContain('核心问题与观众价值');
    expect(output).not.toContain('kaiwu-topic-quality');
  });

  it('五条请求缺一条时只追加补写题，保留已有四条原文', async () => {
    const first = [topic(1, '第一条'), topic(2, '第二条'), topic(3, '第三条'), topic(4, '第四条')].join('\n\n');
    const refill = [topic(1, '补写第五条'), topic(2, '无关第六条')].join('\n\n');
    const delivered = await completeBatch(first, 5, async () => refill);
    expect(countTopicsIn(delivered)).toBe(5);
    for (const title of ['第一条', '第二条', '第三条', '第四条', '补写第五条']) expect(delivered).toContain(title);
    expect(delivered).not.toContain('无关第六条');
  });
});
