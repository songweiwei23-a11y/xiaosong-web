import { describe, expect, it, vi } from 'vitest';
import { completeVideoReport, reportEnd, reportOutline, reportShotNumbers, reportWritingRules, rhythmLines, RHYTHM_HEADING, shotWritingMode } from '@/lib/video-report';
import { splitBreakdownResult } from '@/lib/breakdown-templates';

const report = reportOutline() + '\n' + reportEnd;
const query = (ids: number[]) => '## 镜头切分\n' + ids.map(n => '镜头' + n + '：00:00.0-00:12.0').join('\n') + '\n## 口播和对白\n## 原片分析任务';
const shot = (n: number) => '#### 镜头 ' + n + '｜00:00–00:12\n人物取出盒子并放在桌上供观众核对，交代下一段验证条件。';
const cards = '```json\n' + JSON.stringify(Array.from({ length: 5 }, (_, i) => ({
  no: i + 1, name: '作品' + i, purpose: '流量型', goal: '观众目标', direction: '看点', source_logic: '00:12原片依据', material: { capture: '录屏' },
  first_line: '先看这里', opening: { first_2s: '看秤', payoff_at: '读数' }, segments: [{ do: '拍读数' }], shots: [{ visual: '特写' }],
}))) + '\n```';

describe('视频报告的分段交付', () => {
  // 2026-11-22：第九章改成关键镜头卡片 + 每镜一行的逐镜一览，72 镜以内一次写得下
  it('逐镜一览一行很短，72 镜以内不再分批', () => {
    expect([4, 30, 60, 72].map(shotWritingMode)).toEqual(['full', 'full', 'full', 'full']);
    expect(shotWritingMode(200)).toBe('batch');
    expect(reportShotNumbers(query([1, 42, 600]))).toEqual([1, 42, 600]);
  });
  it('60 镜：关键卡片保留，漏写的镜号按 24 个一批补成一览行并重试；卡片和一览都按原编号排、不重复；方向用不含逐镜的分析生成', async () => {
    const ids = Array.from({ length: 60 }, (_, i) => i * 2 + 1);
    const row = (n: number) => `| ${n} | 00:0${n % 10} | 中景 | 人物取出盒子 | 交代验证条件 |`;
    // 模型自己写了 2 张关键卡片 + 前 10 镜里其余 8 镜的一览行（倒序），还有表头
    const ch9 = shot(3) + '\n\n' + shot(1) + '\n\n**逐镜一览**\n\n| 镜头 | 时间 | 景别 | 画面 | 作用 |\n|---|---|---|---|---|\n' + ids.slice(2, 10).reverse().map(row).join('\n');
    const first = report.replace(/(### 09 [^\n]*\n[^\n]*)/, '$1\n\n' + ch9);
    const batches: number[][] = [];
    const ask = vi.fn(async (q: string, images: boolean) => {
      if (!images) {
        expect(q).toContain('12 最值得拿走的创作逻辑');
        expect(q).not.toMatch(/^\| \d+ \|/m);
        expect(q).not.toContain('#### 镜头');
        return cards;
      }
      const batch = q.match(/逐镜一览」表里的行：([\d、]+)/)![1].split('、').map(Number);
      batches.push(batch);
      return (batches.length === 1 ? batch.slice(1) : batch).map(row).join('\n');
    });
    const out = await completeVideoReport(first, query(ids), ask, () => {});
    expect(batches.map(b => b.length)).toEqual([24, 1, 24, 2]);
    const result = splitBreakdownResult(out);
    expect(result.templates).toHaveLength(5);
    expect([...result.report.matchAll(/^#### 镜头 (\d+)/gm)].map(m => Number(m[1]))).toEqual([1, 3]);
    expect([...result.report.matchAll(/^\| (\d+) \|/gm)].map(m => Number(m[1]))).toEqual(ids.slice(2));
    expect(result.report.match(/\| 镜头 \| 时间 \| 景别 \| 画面 \| 作用 \|/g)).toHaveLength(1);
  });
  it('程序算的节奏数据原样放在第九章开头，也进第十三章用的分析', async () => {
    const q = '## 镜头切分\n## 口播和对白\n' + RHYTHM_HEADING + '\n- 每 10 秒一格：\n  - 00:00–00:10｜切 3 刀 ▮▮▮\n## 原片分析任务';
    const ask = vi.fn(async (_q: string) => cards);
    const out = await completeVideoReport(report, q, ask, () => {});
    expect(out).toMatch(/### 09 逐镜头画面与剪辑\n\n\*\*节奏数据（程序按镜头和口播时间算的）\*\*\n- 每 10 秒一格/);
    expect(String(ask.mock.calls[0][0])).toContain('00:00–00:10｜切 3 刀');
  });
  it('节奏数据：每格切几刀、平均镜长、语速、口播占比、最长无口播段', () => {
    const shots = [{ start: 0, end: 4 }, { start: 4, end: 6 }, { start: 6, end: 12 }, { start: 12, end: 30 }];
    const lines = rhythmLines(shots, [{ start: 0, end: 10, text: '🎼一二三四五六七八九十，' }, { start: 20, end: 30, text: '一二三四五' }], 30);
    expect(lines[0]).toContain('每 10 秒一格');
    expect(lines[1]).toBe('  - 00:00–00:10｜切 2 刀 ▮▮｜平均镜长 4.0 秒｜口播约 1.0 字/秒');
    expect(lines[2]).toBe('  - 00:10–00:20｜切 1 刀 ▮｜平均镜长 18.0 秒｜口播约 0.0 字/秒');
    expect(lines).toContain('- 有口播的时长约占全片 67%，有口播时平均约 0.8 字/秒');
    expect(lines).toContain('- 最长一段没有口播：00:10–00:20（约 10 秒）');
    expect(rhythmLines([], [], 30)).toEqual([]);
  });
  it('提示词：写作通则（字数、原话只在 07 引一次、推测要写依据），新增小节都在原有章里', () => {
    const outline = reportOutline();
    expect(reportWritingRules).toContain('全文约 5 万字');
    expect(reportWritingRules).toContain('同一句原话只在第 07 章引一次');
    for (const k of ['照学的风险', '开场句式', '编导决策', '钩子链', '可复用句式', '植入怎么接进去', '拍摄执行还原', '一人手机降配']) expect(outline).toContain(k);
    expect(outline.match(/^### \d\d /gm)).toHaveLength(12);
  });
  it('未写齐的章节补回原位，已写镜头保留；卡片无法修复时不返回成功', async () => {
    const incomplete = report.slice(0, report.indexOf('### 12')).replace('### 10', shot(9) + '\n\n### 10');
    // 没写到结尾标记：最后写的第 11 章可能截断，连同缺的第 12 章一起重写
    const ask = vi.fn(async (_q: string, images: boolean) => images ? report.slice(report.indexOf('### 11')) : '[]');
    await expect(completeVideoReport(incomplete, query([9]), ask, () => {})).rejects.toThrow('五个拍摄方向');
    expect(ask).toHaveBeenCalledTimes(3);
  });
  it('两次补镜失败不能把缺少镜号的报告当作完成', async () => {
    await expect(completeVideoReport(report, query([9]), async () => shot(10), () => {})).rejects.toThrow('镜号');
  });
  it('数组中对象前多写引号时，无需重新生成，存储的方向块仍是完整 JSON', async () => {
    const result = await completeVideoReport(report, query([]), async () => cards.replace('},{"no":2', '},"{"no":2'), () => {});
    expect(splitBreakdownResult(result).templates).toHaveLength(5);
    expect(JSON.parse(result.split('```json')[1].split('```')[0])).toHaveLength(5);
  });
  it('档案没有的实测完播率不能当作选题事实，退回修正后再交付', async () => {
    const ask = vi.fn().mockResolvedValueOnce(cards.replace('作品0', '完播率差23%')).mockResolvedValueOnce(cards);
    const result = await completeVideoReport(report, query([]), ask, () => {});
    expect(result).not.toContain('23%');
    expect(ask.mock.calls[1][0]).toContain('完播率差23%');
  });
  it('档案的创作方向需要具体对象和素材依据，兼容自然的引用方式', async () => {
    const input = query([]) + '\n## 当前账号档案\n可自己出镜，手上有真实剪辑录屏。';
    const good = cards.replaceAll('"purpose"', '"profile_fit":"使用真实剪辑录屏","purpose"');
    const ask = vi.fn().mockResolvedValueOnce(good.replace('作品0', '真假XXX实测')).mockResolvedValueOnce(good);
    expect(splitBreakdownResult(await completeVideoReport(report, input, ask, () => {})).templates).toHaveLength(5);
    expect(ask.mock.calls[1][0]).toContain('标题有占位符');
  });
});
