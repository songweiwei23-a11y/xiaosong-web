/**
 * 2026-11-22 用户反馈：拆完爆款，没给出「5 条按我的账号档案能复刻拍摄的内容」。
 * 根因：caabb28 的视频拆解第一轮只写到第十二章，告诉模型「第十三章五个新作品另行生成」，
 * 但生成五条的 completeVideoReport 从没被调用；文字拆解没有任何「要 5 条」的检查；
 * 页面在没读出方向块时什么都不显示，模型没写 JSON 时还会把整份报告从「变现方向」标题处截掉。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

const ask = vi.hoisted(() => vi.fn());
vi.mock('@/lib/dify-task', () => ({ askDify: ask }));

import { processGeneration, type ProcessingInput, type ProcessingState } from '@/lib/generation-processing';
import { reportOutline, reportEnd } from '@/lib/video-report';
import { splitBreakdownResult, breakdownDirectionIssues, applyDirectionRepair, buildDirectionRepairPrompt } from '@/lib/breakdown-templates';

const PROFILE = '- 档案名称：阿强剪辑\n可自己出镜，手上有真实剪辑录屏。';
const work = (i: number, extra: Record<string, unknown> = {}) => ({
  no: i + 1, name: '作品' + i, purpose: '变现型', goal: '让想学剪辑的人来咨询', direction: '我录屏演示一个剪辑问题', profile_fit: '使用「真实剪辑录屏」',
  source_logic: '00:03 原片先抛问题', material: { capture: '录下剪辑前后对比' }, first_line: '先看这里',
  opening: { first_2s: '看时间线', payoff_at: '对比画面' }, segments: [{ do: '录屏演示' }], shots: [{ visual: '屏幕特写' }], ...extra,
});
const cards = (n = 5) => '```json\n' + JSON.stringify(Array.from({ length: n }, (_, i) => work(i))) + '\n```';
const ok = (text: string) => ({ ok: true, text, completion: { usage: {} } });

const input = (over: Partial<ProcessingInput>): ProcessingInput => ({
  body: { taskType: '拆解爆款' }, userId: 'qa-user', profileId: 'qa-profile', query: '', searchQuery: '', creationSettings: {},
  boundedIntent: '', boundedTask: false, sourceForReview: '', factMaterial: '', personaFacts: null, topicTask: false,
  topicPlan: null, topicContext: null, priorTopics: [], previousTopic: null, directionSeed: false,
  generationConversationId: '', creativeWindow: false, rawResponse: '', ...over,
});
const state = (fullResponse: string): ProcessingState => ({ fullResponse, capturedConversationId: '', capturedMessageId: '', usageMetadata: {}, outcome: { kind: 'done' }, nextStep: 0 });
const run = (i: ProcessingInput, s: ProcessingState) => processGeneration(i, s, (_stage, f) => f(), () => {});

beforeEach(() => ask.mockReset());

describe('视频拆解：第一轮写完十二章后，服务端真的去生成五条', () => {
  const report = reportOutline() + '\n' + reportEnd;
  const query = '## 镜头切分\n## 口播和对白\n## 原片分析任务\n## 当前账号档案\n' + PROFILE;

  it('有截图的视频拆解：调用方向生成，交付的结果带 5 条按档案的作品', async () => {
    ask.mockImplementation(async (q: unknown) => (String(q).includes('拆片后的本账号创作方向') ? ok(cards()) : { ok: false, message: 'x' }));
    const out = await run(input({ query, rawResponse: report, videoImageIds: ['11111111-1111-1111-1111-111111111111'] }), state(report));
    expect(out.outcome).toEqual({ kind: 'done' });
    const split = splitBreakdownResult(out.fullResponse);
    expect(split.templates).toHaveLength(5);
    expect(split.templates.every((t) => t.profile_fit.includes('真实剪辑录屏'))).toBe(true);
    expect(split.report).toContain('12 最值得拿走的创作逻辑');
    expect(ask.mock.calls.some(([q]) => String(q).includes('拆片后的本账号创作方向'))).toBe(true);
  });

  it('五条写不齐：明说「拆片未完成」，不当成功交付', async () => {
    ask.mockImplementation(async () => ok('```json\n[]\n```'));
    const out = await run(input({ query, rawResponse: report, videoImageIds: ['11111111-1111-1111-1111-111111111111'] }), state(report));
    expect(out.outcome.kind).toBe('error');
    expect(out.outcome.kind === 'error' && out.outcome.message).toMatch(/^拆片未完成/);
  });

  it('接线：路由把截图 id 交给后处理，后处理在 structure_check 里调用 completeVideoReport，补章节时带图', () => {
    const route = readFileSync('app/api/dify/stream/route.ts', 'utf8');
    expect(route).toMatch(/videoReport \? \{ videoImageIds: difyImageFiles\(body\.imageFileIds\)/);
    const proc = readFileSync('lib/generation-processing.ts', 'utf8');
    const step = proc.slice(proc.indexOf("['structure_check'"), proc.indexOf("['topic_review'"));
    expect(step).toContain('completeVideoReport(fullResponse, query');
    expect(step).toContain('imageFileIds: images');
  });

  // 扫描自证：提示词里说「另行生成」的，代码里必须有调用方（这次的缺陷就是说了没做）
  it('扫描：提示词承诺「另行生成」时，生成它的函数在 lib/app 里确实被调用', () => {
    const prompt = readFileSync('lib/viral-breakdown.ts', 'utf8');
    expect(prompt).toContain('另行生成');
    const callers = ['lib/generation-processing.ts', 'app/api/dify/stream/route.ts', 'lib/generation-worker.ts']
      .map((f) => readFileSync(f, 'utf8')).filter((s) => /completeVideoReport\(/.test(s));
    expect(callers.length).toBeGreaterThan(0);
  });
});

describe('文字拆解：不足 5 条时补写一次，只换方向代码块', () => {
  const body = '### 01 原主题\n原主题分析正文\n\n### 优化后的完整脚本\n我今天教你剪辑';
  const draft = (n: number) => '### 变现方向（二创结构，5 个）\n\n' + cards(n) + '\n\n' + body;
  const query = '【工作任务】拆解已有文案\n' + PROFILE + '\n### 变现方向（二创结构，5 个）';

  it('3 条 → 补写成 5 条，正文一字不动，问题清单不进正文', async () => {
    ask.mockResolvedValue(ok('好的：\n' + cards()));
    const out = await run(input({ query, rawResponse: draft(3) }), state(draft(3)));
    expect(splitBreakdownResult(out.fullResponse).templates).toHaveLength(5);
    expect(out.fullResponse).toContain(body);
    expect(out.fullResponse).not.toContain('好的：');
    expect(out.fullResponse).not.toContain('要正好 5 条');
    expect(ask).toHaveBeenCalledTimes(1);
    expect(String(ask.mock.calls[0][0])).toContain('读出 3 条，要正好 5 条');
  });

  it('5 条合格：不调用模型', async () => {
    ask.mockResolvedValue(ok(cards()));
    const out = await run(input({ query, rawResponse: draft(5) }), state(draft(5)));
    expect(splitBreakdownResult(out.fullResponse).templates).toHaveLength(5);
    expect(ask.mock.calls.filter(([q]) => String(q).includes('补写拆解'))).toHaveLength(0);
  });

  it('补写失败：原稿照旧，不报错', async () => {
    ask.mockResolvedValue({ ok: false, message: 'x' });
    const out = await run(input({ query, rawResponse: draft(3) }), state(draft(3)));
    expect(out.outcome).toEqual({ kind: 'done' });
    expect(splitBreakdownResult(out.fullResponse).templates).toHaveLength(3);
  });
});

describe('交付检查和补写的细节', () => {
  const draft = (items: unknown[]) => '### 变现方向\n\n```json\n' + JSON.stringify(items) + '\n```\n\n正文';
  it('查得出：没写 JSON、条数不对、重名、占位符、有档案没写依据', () => {
    expect(breakdownDirectionIssues('正文', true)[0]).toContain('没有写出');
    expect(breakdownDirectionIssues(draft([work(0), work(1)]), true).join()).toContain('读出 2 条');
    expect(breakdownDirectionIssues(draft([0, 1, 2, 3, 4].map((i) => work(i, { name: '同名' }))), true).join()).toContain('作品名相同');
    expect(breakdownDirectionIssues(draft([0, 1, 2, 3, 4].map((i) => work(i, { name: 'XX实测' + i }))), true).join()).toContain('占位符');
    expect(breakdownDirectionIssues(draft([0, 1, 2, 3, 4].map((i) => work(i, { profile_fit: '' }))), true).join()).toContain('profile_fit');
    expect(breakdownDirectionIssues(draft([0, 1, 2, 3, 4].map((i) => work(i, { profile_fit: '' }))), false)).toEqual([]);
  });

  it('补写块换进原稿：截断的残块被换掉；没有结构块时放在标题后面；补写稿坏了不采用', () => {
    const cut = '### 变现方向\n\n```json\n[' + JSON.stringify(work(0)) + ',{"no": 2';
    expect(splitBreakdownResult(applyDirectionRepair(cut, cards())!).templates).toHaveLength(5);
    const md = '### 变现方向\n\n| 方向 |\n\n正文';
    const merged = applyDirectionRepair(md, cards())!;
    expect(splitBreakdownResult(merged).templates).toHaveLength(5);
    expect(merged).toContain('| 方向 |');
    expect(applyDirectionRepair(md, '写不出来')).toBeNull();
  });

  it('补写提示词带原始要求和正文，不带原来的残缺 JSON', () => {
    const p = buildDirectionRepairPrompt({ query: '原始要求XYZ', draft: draft([work(0)]), issues: ['读出 1 条，要正好 5 条'] });
    expect(p).toContain('原始要求XYZ');
    expect(p).toContain('正文');
    expect(p).not.toContain('"no":1');
  });
});

describe('页面：没写 JSON 时不再藏掉整份报告，没读出方向要明说', () => {
  it('方向写成了表格：正文完整显示', () => {
    const s = splitBreakdownResult('### 变现方向\n\n| 方向 | 做法 |\n\n### 01 原主题\n分析正文');
    expect(s.hasStructure).toBe(false);
    expect(s.report).toContain('分析正文');
  });

  it('页面在没读出方向时有提示，后台还在写时说在写', () => {
    const page = readFileSync('app/dashboard/breakdown/page.tsx', 'utf8');
    expect(page).not.toMatch(/if \(!split\.hasStructure\) return null;/);
    expect(page).toContain('这份拆解没有读出 5 条可拍的方向');
    expect(page).toContain('正在按你的账号档案生成 5 条能拍的作品');
  });
});

describe('广告法整理把章名里的「最」去掉后，不再被当成缺章', () => {
  it('「12 值得拿走的创作逻辑」照样认作第十二章，不多调一次模型', async () => {
    const { completeVideoReport } = await import('@/lib/video-report');
    const report = (reportOutline() + '\n' + reportEnd).replace('最值得拿走', '值得拿走').replace('最值得学', '值得学');
    const calls: string[] = [];
    const out = await completeVideoReport(report, '## 镜头切分\n## 口播和对白\n## 原片分析任务', async (q) => { calls.push(q); return cards(); }, () => {});
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('拆片后的本账号创作方向');
    expect(splitBreakdownResult(out).templates).toHaveLength(5);
  });
});
