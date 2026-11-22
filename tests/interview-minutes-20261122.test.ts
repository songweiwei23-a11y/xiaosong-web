// 2026-11-22 产品方：录音转文字要像会议纪要一样识别、整理成编导前采，再建档。
// 1 清洗转写（时间戳、口癖、说话人）→ 2 分段整理成前采纪要、程序合并 → 3 从纪要提取档案。
import { describe, expect, it } from 'vitest';
import {
  buildMinutesPrompt, cleanTranscript, mergeMinutes, minutesItemCount, MINUTES_SECTIONS, parseMinutes, renderMinutes, segmentTranscript,
} from '@/lib/interview-minutes';
import { buildExtractionPrompt, MAX_EXTRACTED_HIGHLIGHTS, sanitizeExtraction } from '@/lib/interview-import';
import { splitStrategyBlock } from '@/lib/interview-strategy';
import { readCode } from './helpers/source';

describe('1 清洗转写', () => {
  it('飞书妙记：「说话人 + 时间」单独一行，变成「说话人：」，同一人连续几行并成一段', () => {
    const raw = '说话人 1  00:00:05\n嗯，您这店开了多久了？\n说话人 2  00:00:09\n开了九年了。\n就是就是在南乐这边。\n说话人 1  00:00:15\n呃，主打什么？';
    const c = cleanTranscript(raw);
    // 「就是就是」并成一个「就是」，口癖「嗯」「呃」删掉
    expect(c.text).toBe('说话人1：您这店开了多久了？\n说话人2：开了九年了。就是在南乐这边。\n说话人1：主打什么？');
    expect(c.speakers).toEqual(['说话人1', '说话人2']);
    expect(c.timestamps).toBe(3);
  });
  it('讯飞听见：行首时间戳 + 「发言人1：」', () => {
    const c = cleanTranscript('[00:00:05] 发言人1：您好\n[00:00:08] 发言人2：嗯嗯，您好，我是做串串的');
    expect(c.text).toBe('发言人1：您好\n发言人2：您好，我是做串串的');
    expect(c.timestamps).toBe(2);
  });
  it('正文里的时间、普通「问：答：」不动；口癖只删单独成词的', () => {
    const raw = '早上 6:00\n我们一般10:30开门\n问：主打什么？\n答：鲜切牛肉，金额不贵。';
    expect(cleanTranscript(raw).text).toBe(raw);
  });
});

describe('2 分段整理与合并', () => {
  it('长文按段落切，每段不超过上限、内容不丢', () => {
    const para = '客户：' + '我们家的牛肉每天早上现切。'.repeat(40);
    const text = Array.from({ length: 30 }, () => para).join('\n');
    const segs = segmentTranscript(text, 5000);
    expect(segs.length).toBeGreaterThan(1);
    expect(segs.every((s) => s.length <= 5000)).toBe(true);
    expect(segs.join('\n')).toBe(text);
    expect(segmentTranscript('短的', 5000)).toEqual(['短的']);
  });
  it('提示词：分清编导和客户、只整理说过的、十个话题、分段时注明第几段', () => {
    const p = buildMinutesPrompt('客户：开了九年', 1, 3, ['说话人 1']);
    expect(p).toContain('第 2 / 3 段');
    expect(p).toContain('编导的提问和猜测不算客户信息');
    for (const s of MINUTES_SECTIONS) expect(p).toContain(s.key);
  });
  it('解析：原话对上原文的算核实，对不上的标待核对；不认识的话题丢掉；手机号去掉', () => {
    const segment = '说话人 2：开了九年了，在南乐这边。电话13812345678';
    const m = parseMinutes(JSON.stringify({
      speakers: { '说话人 1': '编导', '说话人 2': '客户' },
      sections: {
        basics: [{ text: '在南乐开店九年', quote: '开了九年了，在南乐这边' }, { text: '联系电话13812345678', quote: '电话13812345678' }],
        stories: [{ text: '编出来的故事', quote: '原文里没有这句话啊' }],
        made_up: [{ text: '不该出现', quote: 'x' }],
      },
    }), segment);
    expect(m.speakers['说话人2']).toBe('客户');
    const basics = m.sections.find((s) => s.key === 'basics')!.items;
    expect(basics[0].unverified).toBe(false);
    expect(basics[1].text).not.toContain('13812345678');
    expect(m.sections.find((s) => s.key === 'stories')!.items[0].unverified).toBe(true);
    expect(m.sections.map((s) => s.key)).toEqual(MINUTES_SECTIONS.map((s) => s.key));
    expect(() => parseMinutes('不是 JSON', segment)).toThrow();
  });
  it('说话人名去掉空格；各段身份认得不一样时，以第一段为准', () => {
    const seg = (speakers: Record<string, string>) => parseMinutes(JSON.stringify({ speakers, sections: {} }), '');
    const merged = mergeMinutes([seg({ '说话人 1': '编导', '说话人 3': '客户' }), seg({ '说话人1': '编导', '说话人3': '其他' })]);
    expect(merged.speakers).toEqual({ '说话人1': '编导', '说话人3': '客户' });
  });
  it('合并各段：同一句整理或同一句原话只留一次，段数累加', () => {
    const part = (text: string, quote: string) => parseMinutes(JSON.stringify({ sections: { basics: [{ text, quote }] } }), quote);
    const merged = mergeMinutes([part('开店九年', '开了九年了'), part('开店 九年', '另一句'), part('主打牛肉', '开了九年了')]);
    expect(minutesItemCount(merged)).toBe(1);
    expect(merged.segments).toBe(3);
  });
  it('纪要 Markdown：按话题分节，带原话和待核对；存档时不会被「剔策划稿」误删', () => {
    const m = parseMinutes(JSON.stringify({ speakers: { A: '客户' }, sections: {
      basics: [{ text: '在南乐开店九年', quote: '开了九年了' }],
      unclear: [{ text: '营业额说法前后不一', quote: '大概三万吧' }],
    } }), '开了九年了');
    const md = renderMinutes(m);
    expect(md).toContain('# 前采纪要');
    expect(md).toContain('## 基本信息\n- 在南乐开店九年（原话：「开了九年了」）');
    expect(md).toContain('## 待核实\n- 营业额说法前后不一（原话：「大概三万吧」）【待核对】');
    expect(splitStrategyBlock(md).kept).toBe(md);
  });
});

describe('3 从纪要提取档案', () => {
  it('提示词说明输入是纪要、依据从原话里摘、待核对的只作参考；要点放宽到 15 条', () => {
    const p = buildExtractionPrompt('# 前采纪要', true);
    expect(p).toContain('编导前采整理好的纪要');
    expect(p).toContain('从纪要括号里的客户原话中**原样复制**');
    expect(p).toContain('【待核对】的条目只能作参考');
    expect(p).toContain(`最多 ${MAX_EXTRACTED_HIGHLIGHTS} 条`);
    expect(MAX_EXTRACTED_HIGHLIGHTS).toBe(15);
    expect(buildExtractionPrompt('问：开了多久？答：九年')).toContain('可能是问答、聊天记录或录音转写');
  });
  it('纪要随提取结果存历史：清洗时保留结构、去掉敏感信息', () => {
    const minutes = parseMinutes(JSON.stringify({ sections: { basics: [{ text: '在南乐开店九年 13812345678', quote: '开了九年了' }] } }), '开了九年了');
    const kept = sanitizeExtraction({ profileName: '老王串串', fields: [], highlights: [], missing: [], minutes });
    const text = kept.minutes?.sections.find((s) => s.key === 'basics')?.items[0].text ?? '';
    expect(text).toContain('在南乐开店九年');
    expect(text).not.toContain('13812345678');
    expect(sanitizeExtraction({ profileName: 'x', fields: [], highlights: [], missing: [] }).minutes).toBeUndefined();
  });
});

describe('接口和页面接线', () => {
  it('接口：先清洗，再分段整理、合并，再从纪要提取；给足时间', () => {
    const route = readCode('app/api/interview/extract/route.ts');
    expect(route).toMatch(/cleanTranscript\(stripped\.kept\)/);
    expect(route).toMatch(/segmentTranscript\(source\)/);
    expect(route).toMatch(/mergeMinutes\(done\)/);
    expect(route).toMatch(/buildExtractionPrompt\(minutesText, true\)/);
    expect(route).toMatch(/export const maxDuration = 600;/);
    // 纪要全失败时退回直接从原文提取，不让编导白等
    expect(route).toMatch(/useMinutes \? buildExtractionPrompt\(minutesText, true\) : buildExtractionPrompt\(source\)/);
  });
  it('页面：按清洗后的字数算上限，展示纪要，保存时纪要放在原文后面（过长时丢最早的部分）', () => {
    const page = readCode('app/dashboard/interview/page.tsx');
    expect(page).toMatch(/cleanTranscript\(text\)\.text\.length/);
    expect(page).toMatch(/<MinutesPanel minutes=\{extraction\.minutes\} \/>/);
    expect(page).toMatch(/\[source, extraction\.minutes \? renderMinutes\(extraction\.minutes\) : ""\]/);
  });
});
