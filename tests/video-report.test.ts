import { describe, expect, it, vi } from 'vitest';
import { completeVideoReport, reportEnd, reportOutline, reportShotNumbers, shotWritingMode } from '@/lib/video-report';
import { splitBreakdownResult } from '@/lib/breakdown-templates';

const report = reportOutline() + '\n' + reportEnd;
const query = (ids: number[]) => '## 镜头切分\n' + ids.map(n => '镜头' + n + '：00:00.0-00:12.0').join('\n') + '\n## 口播和对白\n## 原片分析任务';
const shot = (n: number) => '#### 镜头 ' + n + '｜00:00–00:12\n人物取出盒子并放在桌上供观众核对，交代下一段验证条件。';
const cards = '```json\n' + JSON.stringify(Array.from({ length: 5 }, (_, i) => ({
  no: i + 1, name: '作品' + i, purpose: '流量型', goal: '观众目标', direction: '看点', source_logic: '00:12原片依据', material: { capture: '录屏' },
  first_line: '先看这里', opening: { first_2s: '看秤', payoff_at: '读数' }, segments: [{ do: '拍读数' }], shots: [{ visual: '特写' }],
}))) + '\n```';

describe('视频报告的分段交付', () => {
  it('按有画面的镜头预算，30镜不压缩，60镜分批', () => {
    expect([4, 30, 45, 60].map(shotWritingMode)).toEqual(['full', 'full', 'compact', 'batch']);
    expect(reportShotNumbers(query([1, 42, 600]))).toEqual([1, 42, 600]);
  });
  it('60 镜逐批送图，漏镜重试，最终按原编号排序，方向独立用分析正文生成', async () => {
    const ids = Array.from({ length: 60 }, (_, i) => i * 2 + 1);
    const batches: number[][] = [];
    const ask = vi.fn(async (q: string, images: boolean) => {
      if (!images) { expect(q).toContain('12 最值得拿走的创作逻辑'); return cards; }
      const batch = q.match(/四级标题和卡片：([\d、]+)/)![1].split('、').map(Number);
      batches.push(batch);
      return (batches.length === 1 ? batch.slice(1) : batch).reverse().map(shot).join('\n');
    });
    const result = splitBreakdownResult(await completeVideoReport(report, query(ids), ask, () => {}));
    expect(batches.map(b => b.length)).toEqual([12, 1, 12, 12, 12, 12]);
    expect(result.templates).toHaveLength(5);
    expect([...result.report.matchAll(/^#### 镜头 (\d+)/gm)].map(m => Number(m[1]))).toEqual(ids);
  });
  it('未写齐的章节补回原位，已写镜头保留；卡片无法修复时不返回成功', async () => {
    const incomplete = report.slice(0, report.indexOf('### 12')).replace('### 10', shot(9) + '\n\n### 10');
    const ask = vi.fn(async (_q: string, images: boolean) => images ? report.slice(report.indexOf('### 12')) : '[]');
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
