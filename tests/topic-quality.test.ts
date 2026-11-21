import { describe, expect, it } from 'vitest';
import { assessTopicBatch, assessTopicQuality, attachTopicQualityMetadata, readTopicQualityMetadata, stripTopicQualityMetadata, topicQualityContract, topicQualityMetadata } from '@/lib/topic-quality';
import type { TopicSection } from '@/lib/topic-library';

const topic = (title: string, body: string): TopicSection => ({ title, body });
const markdown = (...items: TopicSection[]) => items.map((item, index) => `## 选题${index + 1}：${item.title}\n${item.body}`).join('\n\n');

const complete = topic('先看菜单再决定怎么点', [
  '**爆款元素**：成本｜镜头记录同样预算能点到什么。',
  '**表达框架**：过程记录。',
  '**核心问题与观众价值**：第一次来的人怎样在预算内点够。',
  '**取材与内容推进**：拍菜单、实物和实际点单顺序。',
  '**事实边界**：价格以当天菜单为准，未知套餐留给现场确认。',
  '**脚本结构**：从预算写在纸上开始，对照菜单逐项选择，再展示最后拿到的实物。',
].join('\n\n'));

describe('选题质量合同', () => {
  it('识别实际生成的编号栏目、加粗的元素名和独立的关键画面', () => {
    const realFormat = topic('门头走近了还看得清吗', [
      '**1️⃣ 爆款元素**', '**奇葩**（视觉盲区）：两种距离观察招牌。',
      '**2️⃣ 开篇钩子**', '你在路对面看见哪几个字？',
      '- **核心问题与观众价值**：招牌从哪儿能看清？',
      '- **取材与内容推进**：记录同一块招牌。',
      '- **关键画面（3个）**：走近招牌，对齐远景与近景。',
    ].join('\n'));
    expect(topicQualityContract(realFormat)).toMatchObject({ element: 'curious', question: '招牌从哪儿能看清？', material: '记录同一块招牌。', shoot: '走近招牌，对齐远景与近景。' });
    expect(assessTopicQuality({ ...complete, title: '南乐老板怎么接单，郑州老板怎么接单' }).level).toBe('blocked');
  });
  it('从用户可见栏目抽取问题、证据、动作、元素和事实边界', () => {
    expect(topicQualityContract(complete)).toMatchObject({
      title: '先看菜单再决定怎么点',
      question: expect.stringContaining('预算内点够'),
      material: expect.stringContaining('菜单'),
      shoot: expect.stringContaining('预算写在纸上'),
      element: 'cost',
      payoff: expect.stringContaining('同样预算'),
      factBoundary: expect.stringContaining('当天菜单'),
    });
    expect(assessTopicQuality(complete)).toMatchObject({ level: 'accepted', issues: [] });
  });

  it('信息不足但仍可拍时标为待现场补充，而不误删整条', () => {
    const incomplete = topic('第一次去怎么不手忙脚乱', [
      '**爆款元素**：人群｜给第一次到店的人一份动作顺序。',
      '**核心问题与观众价值**：第一次到店的人怎样快速完成点单。',
      '**取材与内容推进**：跟拍一次真实点单。',
      '**脚本结构**：从门口走到取餐口，逐步记录。',
    ].join('\n'));
    const result = assessTopicQuality(incomplete);
    expect(result.level).toBe('needs_confirmation');
    expect(result.issues).toContain('待补已知事实与现场待核实边界');
  });

  it('未经授权的两地平行结构直接阻断', () => {
    const parallel = topic('两地老板分别怎么记单', [
      '**爆款元素**：反差｜比较两地老板的记单方式。',
      '**核心问题与观众价值**：两地分别怎么记单。',
      '**取材与内容推进**：分别采访两地老板。',
      '**事实边界**：答案以现场原话为准。',
      '**脚本结构**：先拍甲地再拍乙地。',
    ].join('\n'));
    expect(assessTopicQuality(parallel).level).toBe('blocked');
  });

  it('旧质量注释只作为兼容读取，并可在交付边界完整剥离', () => {
    const original = markdown(complete);
    const stored = attachTopicQualityMetadata(original);
    expect(stored).toContain('kaiwu-topic-quality');
    expect(readTopicQualityMetadata({ title: complete.title, body: stored.split('\n').slice(1).join('\n') })?.candidateId).toMatch(/^topic-/);
    const cleaned = stripTopicQualityMetadata(stored);
    expect(cleaned).not.toContain('kaiwu-topic-quality');
    expect(cleaned).toContain('核心问题与观众价值');
    expect(cleaned).toContain('先看菜单再决定怎么点');
  });

  it('质量元数据不影响可见栏目解析，并能在标题润色后取回稳定候选 ID', () => {
    const contract = { ...topicQualityContract(complete), candidateId: 'c-01' };
    const stored = topic('润色后的标题', `${topicQualityMetadata(contract)}\n${complete.body}`);
    expect(readTopicQualityMetadata(stored)).toMatchObject({ candidateId: 'c-01', title: '润色后的标题' });
  });

  it('同一证据和主要动作只允许一条留在本批', () => {
    const a = topic('旧菜单上怎么找招牌菜', [
      '**爆款元素**：怀旧｜翻旧菜单找留下的菜名。',
      '**核心问题与观众价值**：旧菜单还留着什么。',
      '**取材与内容推进**：拍一张旧菜单。',
      '**关键证据**：旧菜单。',
      '**主要动作**：翻旧菜单读菜名。',
      '**事实边界**：只拍菜单现有文字。',
      '**脚本结构**：翻到对应页读菜名。',
    ].join('\n'));
    const b = { ...a, title: '旧菜单里还藏着哪些菜名' };
    const results = assessTopicBatch(markdown(a, b));
    expect(results.map(({ level }) => level)).toEqual(['accepted', 'blocked']);
    expect(results[1].issues).toContain('与本批已有选题使用相同证据和主要动作');
  });
});
