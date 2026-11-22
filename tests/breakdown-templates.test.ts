import { describe, it, expect } from 'vitest';
import { splitBreakdownResult, parseBreakdownTemplates, renderCanonical, renderAllCanonical, directionSettings, keepStructureBlock, TEMPLATE_SPEC, TEXT_TEMPLATE_SPEC } from '@/lib/breakdown-templates';
import { buildTextBreakdownPrompt } from '@/lib/text-breakdown';

const tpl = (n: number, goal: string, purpose: string) => ({
  no: n,
  name: `名称${n}`,
  goal,
  purpose,
  direction: `第${n}个方向`,
  profile_fit: `档案事实${n}`,
  segments: [
    { time: '0–3 秒', function: '抓人', knowledge: '四大脚本：情绪型', do: '近景开场', lines: '你有没有遇到过' },
    { time: '3–12 秒', function: '证据', knowledge: '八大元素：反认知', do: '演示', lines: '其实是这样' },
  ],
  opening: { hook: '盲盒', first_2s: '反问', first_5s: '埋期待', payoff_at: '第 9 秒' },
  emotion: { curve: '反转型', peaks: '第 6 秒' },
  shots: [{ no: 1, time: '0–3 秒', size: '近景', camera: '固定', visual: '人物开口', line: '你有没有', role: '抓人', knowledge: '开篇 36 计' }],
  first_line: '你有没有遇到过这种事',
  boards: ['脚本'],
});

const GOALS = ['吸引更多客户', '卖服务', '招代理', '引到私域成交', '建立信任'];
const PURPOSES = ['变现型', '变现型', '变现型', '变现型', '人设型'];
const REPORT_JSON = JSON.stringify(GOALS.map((g, i) => tpl(i + 1, g, PURPOSES[i])), null, 2);
const RESULT = `# 拆解报告
## 一、账号层
内容正文
## 八、变现方向（二创结构，5 个）

\`\`\`json
${REPORT_JSON}
\`\`\``;

describe('拆解结果：正文与结构分开', () => {
  it('真实报告里的未转义原话引号不丢方向', () => {
    const broken = RESULT.replace('档案事实1', '这句原话是"我们店主要做XX"');
    const result = splitBreakdownResult(broken);
    expect(result.incomplete).toBe(false);
    expect(result.templates).toHaveLength(5);
    expect(result.templates[0].profile_fit).toContain('我们店主要做XX');
  });

  it('已登记资源只取生成时的档案快照，模型只提供补拍动作和待确认事项', () => {
    const raw = { ...tpl(1, GOALS[0], PURPOSES[0]), profile_resources: '模型声称有客户证言',
      material: { capture: '拍摄两个开头', verify: '确认两版素材可公开' } };
    const text = '### 变现方向\n```json\n' + JSON.stringify([raw]) + '\n```';
    const [card] = splitBreakdownResult(text, '剪辑录屏').templates;
    expect(renderCanonical(card)).toContain('档案已登记的资源：剪辑录屏');
    expect(renderCanonical(card)).toContain('确认两版素材可公开');
    expect(renderCanonical(card)).not.toContain('模型声称');
    expect(splitBreakdownResult(text).templates[0].profile_resources).toBe('');
  });
  it('正文不含 JSON 和方向标题，结构全部解析出来', () => {
    const s = splitBreakdownResult(RESULT);
    expect(s.hasStructure).toBe(true);
    expect(s.templates).toHaveLength(5);
    expect(s.report).toContain('内容正文');
    expect(s.report).not.toContain('```json');
    expect(s.report).not.toContain('八、变现方向');
  });

  it('每个方向的字段取得到：变现目的、目的类别、方向、档案契合、分段、开篇、情绪曲线、镜头、开头第一句', () => {
    const [first, second] = parseBreakdownTemplates(RESULT);
    expect(first).toMatchObject({ no: 1, goal: '吸引更多客户', purpose: '变现型', direction: '第1个方向', profile_fit: '档案事实1' });
    expect(first.segments).toHaveLength(2);
    expect(first.segments[0]).toMatchObject({ time: '0–3 秒', function: '抓人', knowledge: '四大脚本：情绪型' });
    expect(first.opening.payoff_at).toBe('第 9 秒');
    expect(first.emotion.curve).toBe('反转型');
    expect(first.shots).toHaveLength(1);
    expect(first.first_line).toBe('你有没有遇到过这种事');
    expect(second.goal).toBe('卖服务');
    expect(parseBreakdownTemplates(RESULT)[4].purpose).toBe('人设型');
  });

  it('目的类别只认三种：「变现型（吸引客户）」归为变现型，写别的归为空', () => {
    const raw = JSON.stringify([
      { ...tpl(1, '吸引更多客户', '变现型（吸引客户）') },
      { ...tpl(2, '卖服务', '其他') },
    ]);
    const [a, b] = parseBreakdownTemplates(`## 八、变现方向\n\`\`\`json\n${raw}\n\`\`\``);
    expect(a.purpose).toBe('变现型');
    expect(b.purpose).toBe('');
  });

  it('JSON 坏掉时不崩溃：标记有结构但解析失败，正文照样显示', () => {
    const bad = '## 一、账号层\n正文\n## 八、变现方向\n```json\n[{"no": 1, "goal": \n```';
    const s = splitBreakdownResult(bad);
    expect(s.hasStructure).toBe(true);
    expect(s.templates).toEqual([]);
    expect(s.report).toContain('正文');
  });

  it('没写「八、」标题，也能在整份结果里找到 JSON', () => {
    const noHeading = `## 一、账号层\n正文\n\`\`\`json\n${REPORT_JSON}\n\`\`\``;
    const s = splitBreakdownResult(noHeading);
    expect(s.templates).toHaveLength(5);
    expect(s.report).toContain('正文');
    expect(s.report).not.toContain('```json');
  });

  it('JSON 之后的内容保留在正文里，只去掉代码块本身', () => {
    const s = splitBreakdownResult(`${RESULT}\n\n## 九、补充说明\n这一段要留着`);
    expect(s.report).toContain('## 九、补充说明');
    expect(s.report).not.toContain('```json');
  });

  it('输出被截断在结构块中间：救回已经写完的方向，标记 incomplete，截断的那个不进结果、也不进正文', () => {
    const cut = `## 一、账号层\n正文\n## 八、变现方向\n\`\`\`json\n[${JSON.stringify(tpl(1, '吸引更多客户', '变现型'))},${JSON.stringify(tpl(2, '卖服务', '变现型'))},{"no": 3, "goal": "招代理", "segments": [{"time": "0–3 秒", "function": "抓人", "kn`;
    const s = splitBreakdownResult(cut);
    expect(s.hasStructure).toBe(true);
    expect(s.incomplete).toBe(true);
    expect(s.templates.map((t) => t.goal)).toEqual(['吸引更多客户', '卖服务']);
    expect(s.report).toContain('正文');
    expect(s.report).not.toContain('招代理');
  });

  it('结构块完整闭合：incomplete 为 false', () => {
    expect(splitBreakdownResult(RESULT).incomplete).toBe(false);
  });

  it('变现方向排在报告最前面时，后面的分析照样进正文，结构块不进正文', () => {
    const front = `### 变现方向（二创结构，5 个）\n\n\`\`\`json\n${REPORT_JSON}\n\`\`\`\n\n### 一句话：这条为什么能火\n能火是因为……\n\n### 一、账号层\n账号层内容`;
    const s = splitBreakdownResult(front);
    expect(s.templates).toHaveLength(5);
    expect(s.incomplete).toBe(false);
    expect(s.report).toContain('### 一句话：这条为什么能火');
    expect(s.report).toContain('账号层内容');
    expect(s.report).not.toContain('```json');
    expect(s.report).not.toContain('变现方向（二创结构');
  });

  it('没有结构的结果：hasStructure 为 false', () => {
    expect(splitBreakdownResult('## 一、账号层\n只有正文').hasStructure).toBe(false);
  });
});

describe('二创结构纯文本：完整交给其他板块', () => {
  it('旧报告也保留目的、分段和镜头', () => {
    const [first] = parseBreakdownTemplates(RESULT);
    const text = renderCanonical(first);
    expect(text).toContain('【二创结构 · 方向1：吸引更多客户】');
    expect(text).toContain('变现目的：吸引更多客户');
    expect(text).toContain('为什么适合这个账号：档案事实1');
    expect(text).toContain('分段（2 段，按新片的拍摄顺序');
    expect(text).toContain('1. 0–3 秒｜抓人｜知识：四大脚本：情绪型');
    expect(text).toContain('2. 3–12 秒｜证据｜知识：八大元素：反认知');
    expect(text).toContain('镜头（1 个，新片拍摄建议）');
  });

  it('带走原片证据、档案素材和事实边界', () => {
    const direction = { ...tpl(1, GOALS[0], PURPOSES[0]), source_logic: '09:50 打开蓝盒兑现猜测', material: '有剪辑录屏，客户同意出镜待确认' };
    const [parsed] = parseBreakdownTemplates('### 变现方向\n```json\n' + JSON.stringify([direction]) + '\n```');
    const handoff = renderCanonical(parsed);
    expect(handoff).toContain(direction.source_logic);
    expect(handoff).toContain(direction.material);
    expect(handoff).not.toContain('行业：未指定');
  });

  it('没有档案（profile_fit 为空）就不写「为什么适合」那一行', () => {
    const [first] = parseBreakdownTemplates(RESULT);
    expect(renderCanonical({ ...first, profile_fit: '' })).not.toContain('为什么适合这个账号');
  });

  it('文字拆解没有镜头：不输出镜头小节', () => {
    const [first] = parseBreakdownTemplates(RESULT);
    const text = renderCanonical({ ...first, shots: [] });
    expect(text).not.toContain('镜头（');
  });

  it('同一个方向两次渲染完全一样（可以复制、可以比对）', () => {
    const [first] = parseBreakdownTemplates(RESULT);
    expect(renderCanonical(first)).toBe(renderCanonical(first));
  });

  it('整份带去其他板块：5 个方向全部带上；没有方向时是空串', () => {
    const all = renderAllCanonical(parseBreakdownTemplates(RESULT));
    expect(all).toContain('【二创结构（全部方向及拍摄建议）】');
    expect(all.match(/【二创结构 · 方向/g)).toHaveLength(5);
    expect(renderAllCanonical([])).toBe('');
  });

  it('选中方向的创作设置：目的类别、完整目的（变现目的）、主线；不带行业', () => {
    const [first] = parseBreakdownTemplates(RESULT);
    expect(directionSettings(first)).toEqual({
      purpose: '变现型',
      purposeText: '吸引更多客户',
      focusContent: '吸引更多客户：第1个方向',
      // 2026-11-22：主题用作品名，跳到脚本页一键生成
      topic: '名称1',
    });
    expect(directionSettings({ ...first, goal: '', direction: '', purpose: '' })).toEqual({
      purpose: undefined,
      purposeText: undefined,
      focusContent: undefined,
      topic: first.name,
    });
  });
});

describe('整理后的结构块被改坏：换回模型原文', () => {
  const ORIGINAL = `### 变现方向（二创结构，5 个）\n\n\`\`\`json\n${REPORT_JSON}\n\`\`\`\n\n### 一句话：这条为什么能火\n能火是因为……`;

  it('按行替换把 JSON 的一行换成了占位：换回原文的结构块，正文的其他修改保留', () => {
    const broken = ORIGINAL.replace('"goal": "吸引更多客户"', '【待确认：这句需要用你的真实情况填写】').replace('能火是因为……', '能火是因为修正后的话');
    expect(splitBreakdownResult(broken).incomplete).toBe(true);
    const fixed = keepStructureBlock(ORIGINAL, broken);
    expect(splitBreakdownResult(fixed).incomplete).toBe(false);
    expect(parseBreakdownTemplates(fixed)).toHaveLength(5);
    expect(fixed).toContain('能火是因为修正后的话');
  });

  it('结构块本来就没改坏：用整理后的版本', () => {
    const edited = ORIGINAL.replace('能火是因为……', '能火是因为修正后的话');
    expect(keepStructureBlock(ORIGINAL, edited)).toBe(edited);
  });

  it('原文的结构块本来就坏：不去动', () => {
    const badOriginal = ORIGINAL.replace('"no": 1,', '"no": 1 "x",');
    const edited = badOriginal.replace('能火是因为……', '能火是因为修正后的话');
    expect(keepStructureBlock(badOriginal, edited)).toBe(edited);
  });

  it('结构块整块被删了：放回「变现方向」标题后面', () => {
    const removed = `### 变现方向（二创结构，5 个）\n\n### 一句话：这条为什么能火\n能火是因为……`;
    const fixed = keepStructureBlock(ORIGINAL, removed);
    expect(parseBreakdownTemplates(fixed)).toHaveLength(5);
    expect(fixed).toContain('### 一句话：这条为什么能火');
  });
});

describe('提示词：变现方向要求 JSON，文字拆解也一样', () => {
  it('方向格式要求 JSON 代码块，字段固定，5 个方向，带变现目的和档案契合', () => {
    expect(TEMPLATE_SPEC).toContain('```json');
    expect(TEMPLATE_SPEC).toContain('"goal"');
    expect(TEMPLATE_SPEC).toContain('"profile_fit"');
    expect(TEMPLATE_SPEC).toContain('"segments"');
    expect(TEMPLATE_SPEC).toContain('"shots"');
    expect(TEMPLATE_SPEC).toContain('5 个');
    expect(TEMPLATE_SPEC).not.toContain('### 九');
  });

  it('文字拆解：5 个变现方向，没有档案时提醒选档案，不再给 2～3 个延伸方向', () => {
    const p = buildTextBreakdownPrompt('今天教你挑牛肉', '', {} as any);
    expect(p).toContain(TEXT_TEMPLATE_SPEC);
    expect(p).toContain('八大爆款元素');
    expect(p).toContain('选好档案就能生成按你账号来的变现方向');
    expect(p).not.toContain('下一步可以延伸的方向');
    expect(p).not.toContain('### 九');
  });

  // 2026-11-01 整改阶段 5.1：文字拆解没有镜头，不要 shots；开篇只要钩子和兑现点；JSON 紧凑写
  it('文字拆解的模板不要镜头和前 2 秒、前 5 秒，JSON 一个方向一行；视频拆解的模板不变', () => {
    expect(TEXT_TEMPLATE_SPEC).not.toMatch(/"shots"|first_2s|first_5s/);
    expect(TEXT_TEMPLATE_SPEC).toContain('一个方向占一行');
    expect(TEMPLATE_SPEC).toMatch(/"shots"/);
    expect(TEMPLATE_SPEC).toMatch(/first_2s/);
  });

  it('文字拆解的方向没有前 2 秒、前 5 秒时，二创结构里不写「未写」', () => {
    const [t] = parseBreakdownTemplates('### 变现方向\n```json\n[{"no":1,"goal":"卖服务","name":"先问再剪","purpose":"变现型","direction":"d","segments":[{"time":"0–3 秒","function":"抓人","knowledge":"开篇 36 计：盲盒","do":"x","lines":"y"}],"opening":{"hook":"盲盒","payoff_at":"第 3 秒"},"emotion":{"curve":"反转型","peaks":"第 5 秒反转"},"first_line":"f","boards":["脚本"]}]\n```');
    const text = renderCanonical(t);
    expect(text).toContain('开篇：钩子 盲盒；兑现在 第 3 秒');
    expect(text).not.toMatch(/前 [25] 秒 未写/);
  });
});
