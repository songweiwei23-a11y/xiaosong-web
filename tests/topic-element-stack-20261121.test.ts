// 2026-11-21 产品方重定选题创意档位：容易执行 1 个元素；中等创意 1 个做足（原来高创意的实际效果）；
// 高创意每条叠加 2 个爆款元素（流量、人设、变现都叠）。素材撑不起时允许 1 个但写明原因。
// 选题是交付物：元素数只靠提示词约束，生成后只统计、不改正文。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DIFFICULTY_HINTS, elementFieldFormat, elementStackRule, elementsPerTopic, stackedElementCount } from '@/lib/viral-elements';
import { buildTopicBoardQuery, type TopicBoardInput } from '@/lib/boards/topic-query';
import { resolveMix } from '@/lib/content-mix';
import { anchorDirectionDraft, directionAnglesPrompt, directionTopicContext, selectTopicAngles, type TopicAngle } from '@/lib/direction-topic-plan';
import type { CreatorContext } from '@/lib/creator-context';

const CTX = { profile: null, positioning: null, dealReasons: [] } as unknown as CreatorContext;
function input(over: Partial<TopicBoardInput> = {}): TopicBoardInput {
  return {
    creatorContext: CTX, selectedProfile: null, positioningForCtx: null, topicCount: 6, topicType: '选题', topicRole: '按配比',
    mode: 'full', sourceReference: '', sourceFrom: '', incomingSetup: null, keyword1: '社区面馆', keyword2: '', keyword3: '',
    personalRequirement: '', currentSettings: {}, accountStage: '', fansLevel: '', avgViewsInput: '', selectedPlatforms: [],
    selectedTracks: [], selectedContentTypes: [], selectedStyles: [], positioningExtra: '', selectedElements: [], dealReasonLabels: [],
    benchmarkAccounts: '', viralCases: '', difficulty: '高创意', withHook: false, tactic: '', route: '两种都出', routeExplicit: false,
    resolvedMix: resolveMix(null, null, ''), quickTopics: false, ...over,
  };
}

describe('档位：容易 1、中等 1 做足、高创意叠加 2', () => {
  it('每档的元素数和页面说明', () => {
    expect(['容易执行', '中等创意', '高创意'].map(elementsPerTopic)).toEqual([1, 1, 2]);
    expect(DIFFICULTY_HINTS['高创意']).toContain('叠加 2 个');
    expect(DIFFICULTY_HINTS['中等创意']).toContain('做足');
  });
  it('选题页和助理默认高创意', () => {
    expect(readFileSync('app/dashboard/topic/page.tsx', 'utf8')).toContain('useState("高创意")');
    expect(readFileSync('lib/assistant/boards.ts', 'utf8')).toContain("input.difficulty?.trim() || '高创意'");
  });
});

describe('叠加的标准写进提示词', () => {
  it('高创意：两个元素落在同一件事里，拼接和贴标签不算，三种目的都叠，撑不起写原因', () => {
    const { query } = buildTopicBoardQuery(input());
    expect(query).toContain('每条叠加两个爆款元素');
    expect(query).toContain('两个话题拼成一个标题');
    expect(query).toContain('人设型的辅元素用来让观众更信这个人');
    expect(query).toContain('辅元素：无，原因');
    expect(query).toContain(elementFieldFormat(2));
    expect(query).not.toContain('一个用好，比几个硬拼强');
  });
  it('中等创意：只用一个主元素做足，不提辅元素', () => {
    const { query } = buildTopicBoardQuery(input({ difficulty: '中等创意' }));
    expect(query).toContain('每条只用一个主爆款元素，但要做足');
    expect(query).toContain('每条选题用 1 个爆款元素');
    expect(query).not.toContain('辅元素');
  });
  it('规则文本本身：两档不同', () => {
    expect(elementStackRule(2)).toContain('同一个画面里互相放大');
    expect(elementStackRule(1)).not.toContain('辅元素');
  });
});

describe('从创作方向带来的选题：策划、成稿、拼装都带上辅元素', () => {
  const reference = '### 方向1：后厨出餐\n- **视频目的**：流量型\n- **内容方向**：午高峰后厨出餐的门道\n- **内容类型**：四大脚本·晒过程·过程展示';
  it('难度传到方向上下文；高创意时成稿要求写主元素＋辅元素', () => {
    const high = directionTopicContext(reference, undefined, '一人拍摄', [], [], '一人拍摄', 2)!;
    const mid = directionTopicContext(reference, undefined, '一人拍摄', [], [], '一人拍摄')!;
    expect(high.elementsPerTopic).toBe(2);
    expect(directionAnglesPrompt(high, [], 3)).toContain('主元素名＋辅元素名');
    expect(directionAnglesPrompt(mid, [], 3)).not.toContain('辅元素名');
  });
  it('策划结果里的辅元素：合法才收，和主元素相同或不在可用范围的丢掉', () => {
    // 每行的镜头和看点各不相同（相同的会被去重）
    const row = (element: string, element2: string, question: string) => ({ element, element2, stack: '便宜和不亏是同一个镜头', question, material: '素材：' + question, shoot: '镜头：' + question, payoff: '看点：' + question });
    const angles = selectTopicAngles(JSON.stringify({ angles: [
      row('cost', 'contrast', '一碗面成本多少？'),
      row('contrast', 'contrast', '老客为什么只点这一碗？'),
      row('people', 'xxx', '谁最常来吃夜宵？'),
    ] }), ['cost', 'contrast', 'people'], 5);
    const byMain = Object.fromEntries(angles.map(a => [a.element, a]));
    expect(byMain.cost.element2).toBe('contrast');
    expect(byMain.cost.stack).toBe('便宜和不亏是同一个镜头');
    expect(byMain.contrast.element2).toBeUndefined();
    expect(byMain.people.element2).toBeUndefined();
    expect(byMain.people.stack).toBeUndefined();
  });
  it('拼装成稿时爆款元素一栏写成「成本＋反差｜叠加方式；看点」', () => {
    const angle: TopicAngle = { element: 'cost', element2: 'contrast', stack: '便宜和不亏是同一个镜头', title: '9块9一碗面亏不亏', question: '亏不亏？', material: '进货单', shoot: '称料算账', payoff: '看到真实成本' };
    const draft = anchorDirectionDraft('## 选题1：9块9一碗面亏不亏\n**视频目的**：流量型', [angle]);
    expect(draft).toContain('**爆款元素**：成本＋反差｜便宜和不亏是同一个镜头；看到真实成本');
    expect(stackedElementCount(draft)).toBe(2);
  });
});

describe('生成后只统计，不改正文', () => {
  it('数元素栏里写了几个八大元素，只看「｜」前面', () => {
    expect(stackedElementCount('**爆款元素**：成本＋反差｜老板算账')).toBe(2);
    expect(stackedElementCount('- **爆款元素**：主元素是反差｜看点里提到成本')).toBe(1);
    expect(stackedElementCount('**1️⃣ 爆款元素**：人群｜看点（辅元素：无，原因：只有一个可拍场景）')).toBe(1);
    expect(stackedElementCount('**视频目的**：流量型')).toBe(0);
    // 真实输出：标签单独一行，内容在下一行；成交理由「有特色」不算元素
    expect(stackedElementCount('**1️⃣ 爆款元素**\n人群＋反差｜点名北方人')).toBe(2);
    expect(stackedElementCount('**1️⃣ 爆款元素**\n反差＋有特色｜地域反差')).toBe(1);
  });
  it('示例不能被照抄：规则里不再给具体商品和价格的标题', () => {
    expect(elementStackRule(2)).not.toMatch(/9块9|一碗的面/);
    expect(elementStackRule(2)).toContain('不许照抄成标题');
    expect(elementStackRule(2)).toContain('成交理由（有特色、性价比、专业强等）不是爆款元素');
  });
  it('统计写进用量记录，选题正文不被改写', () => {
    const src = readFileSync('lib/generation-processing.ts', 'utf8');
    expect(src).toContain('elements_stacked: topics.filter(t => stackedElementCount(t.body) >= 2).length');
    expect(src).toContain('选题是用户拿走的交付物：不得在生成后改写、筛掉');
  });
});
