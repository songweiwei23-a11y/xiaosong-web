/**
 * 脚本口播写全（2026-11-22 产品方，lib/script-full-copy）：
 * 「南乐老板听代运营报价」那条开场和三个案例全是【换成你接待的真实咨询：……】，能念的只有约 170 字。
 */
import { describe, expect, it } from 'vitest';
import { buildAdaptiveScriptPrompt } from '@/lib/script-design';
import { factGuardTail } from '@/lib/fact-guard';
import { buildFactFixPrompt } from '@/lib/fact-fix';
import { unsupportedFacts } from '@/lib/quality-checks';
import { scriptRepairReason, spokenStep, spokenPlaceholders, acceptScriptRepair, buildScriptRepairPrompt } from '@/lib/script-repair';
import { HOST_FIRST_RULE, HOST_FIRST_RULE_SCRIPT, hostFirstRuleFor } from '@/lib/host-first';
import { SCRIPT_FULL_COPY_RULE, placeholderCount } from '@/lib/script-full-copy';

const NANLE = `## 第1步：脚本策略卡
策略。
## 第2步：纯文字文案
【换成你接待的真实咨询：上个月有个南乐老板问我代运营多少钱，我说3000块一个月】——他第一句话问的不是贵不贵。
【换成你接待的真实咨询：他第一句话问的是「这3000块包括拍摄吗」——我说包括，他接着问「那包不包剪辑」「一个月能拍几条」】
【换成你接待的真实咨询：还有个老板，我报完价，他第一句话问的是「能管多久」「是包月还是包年」】
【换成你接待的真实咨询：第三个老板问的是「包不包上门」「我要不要自己准备什么」】
你发现没有，南乐老板听到报价，第一句话不是说贵或便宜，而是先问包括什么。
他们在算：这个价格能买到什么服务、这些服务值不值这个价格。
所以如果你是南乐老板，听到代运营报价，别着急说贵。
先问清楚：包括拍摄吗？能管多久？一个月拍几条？拍完给不给改？
问清楚了再算值不值。
县城老板听报价，先问包括什么，再算值不值——这才是会算账。
你听到代运营报价第一句会问什么？评论区说说。
## 第3步：完整分镜脚本
略。`;

describe('字数：占位里的字不算台词', () => {
  it('南乐那条：能念的不到 200 字，判为写短；占位 4 处', () => {
    const n = spokenStep(NANLE)!;
    expect(n).toBeGreaterThan(120);
    expect(n).toBeLessThan(200);
    expect(spokenPlaceholders(NANLE)).toBe(4);
    expect(scriptRepairReason(NANLE, 'AI推荐')).toBe('short');
  });
  it('字数够但留着占位：也要修', () => {
    // 补到 470 字左右（每句 11 字），只剩占位这一个问题
    const pad = Math.ceil((470 - spokenStep(NANLE)!) / 11);
    const full = NANLE.replace(/## 第3步/, `${'我把这件事从头讲给你听。'.repeat(pad)}\n## 第3步`);
    expect(scriptRepairReason(full, 'AI推荐')).toBe('placeholder');
  });
  it('修复稿占位没减少就不采用', () => {
    const longer = NANLE.replace(/## 第3步/, `${'我把这件事从头讲给你听。'.repeat(20)}\n## 第3步`);
    expect(acceptScriptRepair(longer, 'AI推荐', spokenStep(NANLE), 4)).toBe(false);
    const filled = longer.replace(/【换成你接待的真实咨询：([^】]*)】/g, '$1');
    expect(acceptScriptRepair(filled, 'AI推荐', spokenStep(NANLE), 4)).toBe(true);
  });
  it('修复提示词要求把占位写成能念的示范台词', () => {
    const p = buildScriptRepairPrompt({ text: NANLE, reason: 'short', spoken: spokenStep(NANLE), duration: 'AI推荐' });
    expect(p).toContain('写成 IP 本人能直接念的完整示范台词');
    expect(buildScriptRepairPrompt({ text: NANLE, reason: 'placeholder', duration: 'AI推荐' })).toContain('出镜人拿到念不了');
  });
});

describe('提示词：脚本不再教模型留占位', () => {
  const prompt = buildAdaptiveScriptPrompt({ topic: '南乐老板听代运营报价第一句问什么', platform: '抖音', duration: 'AI推荐', context: '', source: '待采访：街头问本地老板', requirements: '这条要采访三个老板', settings: {} });
  it('带上口播写全，且是 IP 出镜 vlog + 画外音', () => {
    expect(prompt).toContain(SCRIPT_FULL_COPY_RULE);
    expect(prompt).toContain('vlog');
    expect(prompt).not.toContain('【采访落地】');
  });
  it('扫描：脚本提示词里不再有「标为待核实」「写成提问或待核实」「按现场真实回答」占位指令（扫描自证非空：旧规则里确实有这几句）', () => {
    const banned = ['标为待核实', '没有就写成提问或待核实', '受访者未知回答只写', '写成【待测量】'];
    expect(banned.some((b) => HOST_FIRST_RULE.includes(b))).toBe(true);
    for (const b of banned) expect(prompt).not.toContain(b);
    expect(HOST_FIRST_RULE_SCRIPT).not.toContain('没有就写成提问或待核实');
    expect(hostFirstRuleFor('脚本生成')).toBe(HOST_FIRST_RULE_SCRIPT);
    expect(hostFirstRuleFor('选题策划')).toBe(HOST_FIRST_RULE);
  });
  it('交稿前最后一查：脚本版不让写【换成你接待的真实客户】', () => {
    expect(factGuardTail([])).toContain('【换成你接待的真实客户');
    expect(factGuardTail([], { spoken: true })).not.toContain('【换成你接待的真实客户');
    expect(factGuardTail([], { spoken: true })).toContain('不留【换成你……】【待确认】这类占位');
  });
});

describe('生成后的事实修正：脚本里的示范情节不改成占位', () => {
  const story = '前两天来了一对小夫妻，进门就问这沙发能不能坐。';
  it('脚本模式不报客户故事，其他板块照报', () => {
    expect(unsupportedFacts(story, '').some((x) => x.startsWith('客户故事'))).toBe(true);
    expect(unsupportedFacts(story, '', { spoken: true }).some((x) => x.startsWith('客户故事'))).toBe(false);
  });
  it('脚本模式照样拦编的价格和承诺，提示里不出现占位', () => {
    const issues = unsupportedFacts('人均 68 元，不满意全额退。', '', { spoken: true });
    expect(issues.some((x) => x.startsWith('价格'))).toBe(true);
    expect(issues.some((x) => x.startsWith('经营承诺'))).toBe(true);
    expect(issues.every((x) => placeholderCount(x) === 0)).toBe(true);
  });
  it('修正提示词：脚本模式不让写【待确认】，改成能念出口的说法', () => {
    const p = buildFactFixPrompt({ text: story, issues: ['价格「3000 块」'], spoken: true });
    expect(p).toContain('能念出口的说法');
    expect(p).not.toContain('用【待确认：这里填……】占位');
    expect(buildFactFixPrompt({ text: story, issues: ['x'] })).toContain('用【待确认：这里填……】占位');
  });
});

describe('字数实打实：时长换算和分段定字数', () => {
  it('「1分30秒」「1分钟30秒」按 90 秒算（原来只认到 30 秒）', async () => {
    const { scriptSpokenTarget, durationRangeSeconds } = await import('@/lib/ai-recommend');
    expect(scriptSpokenTarget('1分30秒')).toMatchObject({ lo: 405, hi: 450 });
    expect(scriptSpokenTarget('1分钟30秒')).toMatchObject({ lo: 405, hi: 450 });
    expect(scriptSpokenTarget('90秒')).toMatchObject({ lo: 405, hi: 450 });
    expect(scriptSpokenTarget('60秒')).toMatchObject({ lo: 270, hi: 300 });
    expect(scriptSpokenTarget('AI推荐')).toMatchObject({ lo: 450, hi: 500 });
    expect(scriptSpokenTarget('3-5分钟')).toMatchObject({ lo: 900, hi: 1500 });
    expect(scriptSpokenTarget('15 秒')).toMatchObject({ lo: 68, hi: 75 });
    expect(durationRangeSeconds('1.5分钟')).toEqual({ lo: 90, hi: 90 });
  });
  it('脚本提示词要求先在策略卡里分段定字数', async () => {
    const { scriptLengthRule } = await import('@/lib/ai-recommend');
    expect(scriptLengthRule('60秒')).toContain('分段字数');
    expect(scriptLengthRule('60秒')).toContain('270～300 字');
    expect(scriptLengthRule('AI推荐')).toContain('分段字数');
  });
  it('段落名、动作提示不算念出来的字', () => {
    const t = '## 第2步：纯文字文案\n【开场钩子】今天说个事。（停顿）\n## 第3步：分镜';
    expect(spokenStep(t)).toBe(5);
  });
});
