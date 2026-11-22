/**
 * 2026-11-22 产品方看了第一版（1.3～1.6 万字）后定：
 * 1. 每章要全面分析、写厚：全文约 5 万字，分两次写（01～08 一次，服务端带图再写 09～12）
 * 2. 5 个方向要作为第 13 章写进报告正文结尾（复制、下载 Word 一起带上）
 * 3. 方向跳到其他板块要能一键生成：主题用作品名，整份方向带过去
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { completeVideoReport, reportOutline, reportEnd, PART1_LAST } from '@/lib/video-report';
import { splitBreakdownResult, directionsChapter, directionSettings } from '@/lib/breakdown-templates';

const work = (i: number) => ({
  no: i + 1, name: '陪老板拍第一条' + i, purpose: '变现型', goal: '让本地老板来咨询', direction: '我陪老板现场拍', profile_fit: '用「老客户愿意出镜」',
  source_logic: '借06决策1：00:03 先抛问题', material: { capture: '录下老板卡壳和最后一遍' }, first_line: '今天陪老板拍第一条',
  opening: { hook: '盲盒', first_2s: '老板张嘴又停住', payoff_at: '最后一遍说顺' },
  segments: [{ time: '0-8秒', function: '钩子', knowledge: '盲盒型钩子', do: '拍老板紧张', lines: '这句话他说了三遍还是卡壳' }],
  shots: [{ time: '0-3秒', size: '中景', camera: '固定', visual: '老板对镜头', line: '今天陪老板', role: '建立悬念' }],
});
const cards = '```json\n' + JSON.stringify(Array.from({ length: 5 }, (_, i) => work(i))) + '\n```';
const query = '## 这条视频\n- 一共 98 个镜头，平均每个 2.9 秒\n## 镜头切分\n镜头1：00:00.0-00:00.1\n镜头2：00:00.1-00:02.8\n## 口播和对白\n## 原片分析任务\n## 当前账号档案\n老客户愿意出镜';
const rows = '**逐镜一览**\n\n| 镜头 | 时间 | 景别 | 画面 | 作用 |\n|---|---|---|---|---|\n| 1 | 00:00 | 全景 | 停车楼外景 | 开场 |\n| 2 | 00:00 | 近景 | 车内 | 抓人 |';

describe('两轮写：第一轮 01～08，服务端带图再写 09～12', () => {
  it('第一轮写完 08 章就收尾；第二轮带图、带上已写好的章节和第九章的镜头说明，拼成完整十二章再出五条', async () => {
    expect(PART1_LAST).toBe(8);
    const first = reportOutline(1, 8) + '\n' + reportEnd;
    const part2 = reportOutline(9, 12).replace(/(### 09 [^\n]*\n[^\n]*)/, '$1\n\n' + rows) + '\n' + reportEnd;
    const calls: Array<[string, boolean, string]> = [];
    const ask = vi.fn(async (q: string, images: boolean, stage: string) => { calls.push([q, images, stage]); return images ? part2 : cards; });
    const out = await completeVideoReport(first, query, ask, () => {});
    expect(calls).toHaveLength(2);
    const [q2, images2, stage2] = calls[0];
    expect(images2).toBe(true);
    expect(stage2).toBe('写 09～12 章（逐镜、包装、结尾和可借逻辑）');
    expect(q2).toContain('### 09 逐镜头画面与剪辑\n约 1.5 万字');
    expect(q2).toContain('### 12 最值得拿走的创作逻辑\n约 6000 字');
    expect(q2).toContain('第九章注明：共检出 98 镜，有图 2 镜');
    expect(q2).toContain('关键镜头卡片 15～20 张');
    expect(q2).toContain('## 已经写好的章节（只供引用段号和决策编号，不要重写）\n### 01 一眼看懂这条片');
    const split = splitBreakdownResult(out);
    expect(split.templates).toHaveLength(5);
    expect(split.report.match(/^### \d\d /gm)).toHaveLength(12);
  });

  it('字数：01～08 约 2.1 万字，09～12 约 2.7 万字，全文约 5 万字', () => {
    const sum = (t: string) => [...t.matchAll(/约 ([\d.]+) ?(万)?字/g)].reduce((x, m) => x + Number(m[1]) * (m[2] ? 10000 : 1), 0);
    expect(sum(reportOutline(1, 8))).toBe(21000);
    expect(sum(reportOutline(9, 12))).toBe(27000);
  });
});

describe('第 13 章写进报告正文结尾', () => {
  const [t] = splitBreakdownResult('### 变现方向\n\n' + cards).templates;

  it('排成可读文字：作品名、看点、借什么、素材、开头第一句、分段台词、镜头', () => {
    const text = directionsChapter([t]);
    expect(text.startsWith('### 13 当前档案可以怎么拍')).toBe(true);
    for (const k of ['#### 方向 1｜陪老板拍第一条0', '**从原片借什么**：借06决策1', '**为什么适合这个账号**：用「老客户愿意出镜」', '**开头第一句**：今天陪老板拍第一条', '台词：这句话他说了三遍还是卡壳', '画面：老板对镜头']) expect(text).toContain(k);
    expect(directionsChapter([t], false).startsWith('### 当前档案可以怎么拍')).toBe(true);
    expect(directionsChapter([])).toBe('');
  });

  it('页面：报告正文（显示、复制、下载 Word、继续创作）接上第 13 章；下面是一键接着创作的按钮', () => {
    const page = readFileSync('app/dashboard/breakdown/page.tsx', 'utf8');
    expect(page).toContain('directionsChapter(resultParts.templates');
    expect(page).toContain('result={reportBody}');
    expect(page).toContain('<CreationLinks body={reportBody}');
    expect(page).toContain('一键写成脚本');
    expect(page).toContain('复制这条');
  });
});

describe('跳转一键生成：主题用作品名', () => {
  it('创作设置和跳转、收藏的主题都先用作品名', () => {
    const [t] = splitBreakdownResult('### 变现方向\n\n' + cards).templates;
    expect(directionSettings(t).topic).toBe('陪老板拍第一条0');
    const page = readFileSync('app/dashboard/breakdown/page.tsx', 'utf8');
    expect(page).toContain('topic: t.name || t.direction }');
    expect(page).not.toContain('topic: t.direction || t.name');
  });
});
