// 2026-11-22 三类视频口径统一（docs/design/three-video-types-unify-plan.md，产品方同意）：
// 原来各板块拿到的说法不一样——定位、起号用 lib/content-roles 现行版；选题用 10-21 冻结版（流量型「主力是三十六计……街头采访」、
// 「观点类归人设型」）；创作方向、内容规划只带一行三句。现在全站从 lib/content-roles 一处切不同长度。
// 这里守三件事：各板块都用上同一份；10-21 版的旧说法不再出现；切出来的长度不超预算（守 10-29「别叠规则」的教训）。
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BIG_TRAFFIC_STANDARD, CONTENT_ROLE_LIST, ROLE_JUDGE_ORDER, ROLE_SPECS, roleBrief, roleInferRule, roleView, rolesGuide,
} from '@/lib/content-roles';
import * as toolFirst from '@/lib/tool-first-1021';
import { buildDirectionPrompt } from '@/lib/direction';
import { buildContentPlanPrompt } from '@/lib/content-plan';
import { resolveMix } from '@/lib/content-mix';
import { buildTopicBoardQuery, type TopicBoardInput } from '@/lib/boards/topic-query';
import { buildPositioningPrompt } from '@/lib/positioning-standards';
import { buildGrowthPlanPrompt } from '@/lib/growth-standards';
import { buildReviewPrompt } from '@/lib/review-standards';
import type { CreatorContext } from '@/lib/creator-context';
import { stripComments } from './helpers/source';

/** 10-21 冻结版里和 10-25 之后口径冲突的原话 */
const OLD_1021 = ['主力是三十六计里标了流量型的打法', '观点类（聊观点）也归人设型', '三有（有用、有趣、有共鸣）符合其中一条就行；任何脚本结构配上爆款元素都是大流量'];

const EMPTY_CTX = { profile: null, positioning: null, dealReasons: [] } as unknown as CreatorContext;
function topicInput(over: Partial<TopicBoardInput> = {}): TopicBoardInput {
  return {
    creatorContext: EMPTY_CTX, selectedProfile: null, positioningForCtx: null, topicCount: 10,
    topicType: '选题（流量型、人设型、变现型按配比搭配）', topicRole: '按配比', mode: 'quick', sourceReference: '', sourceFrom: '',
    incomingSetup: null, keyword1: '', keyword2: '', keyword3: '', personalRequirement: '', currentSettings: {}, accountStage: '',
    fansLevel: '', avgViewsInput: '', selectedPlatforms: [], selectedTracks: [], selectedContentTypes: [], selectedStyles: [],
    positioningExtra: '', selectedElements: [], dealReasonLabels: [], benchmarkAccounts: '', viralCases: '', difficulty: '中等创意',
    withHook: true, tactic: '', route: '两种都出', routeExplicit: false, resolvedMix: resolveMix(null, null, ''), quickTopics: false,
    ...over,
  };
}

const prompts = (): Record<string, string> => ({
  创作方向: buildDirectionPrompt({ purposes: ['store', 'persona'], formats: ['any'], count: 5, depth: 'full', profileSummary: '- 档案名称：测试小店' }),
  内容规划: buildContentPlanPrompt({ lastMonth: '1-4', recordedLastMonth: 2, count: 8, focus: [], events: '', notes: '', resolved: resolveMix(null, null, ''), today: new Date(2026, 10, 22) }),
  选题按配比: buildTopicBoardQuery(topicInput()).query,
  选题流量型: buildTopicBoardQuery(topicInput({ topicRole: '流量型', topicType: '流量型选题' })).query,
  选题人设型: buildTopicBoardQuery(topicInput({ topicRole: '人设型', topicType: '人设型选题' })).query,
  账号定位: buildPositioningPrompt({ profileSummary: '- 档案名称：测试小店', additionalNotes: '', focus: 'full' }),
  起号: buildGrowthPlanPrompt({}),
  审稿: buildReviewPrompt({ draftContent: '稿子', platform: '抖音', duration: '60秒', scriptType: '教知识', reviewDimensions: '', optimizationGoals: '', benchmarkScript: '', compareMode: false, severityLabels: false }),
});

describe('三类视频口径统一：一个出处', () => {
  it('要替内容定类别的板块（规划、方向、选题按配比、定位、起号、审稿）都带同一句判定顺序', () => {
    // 单一目的的选题已经定好了类别，用 roleBrief（流量型那份自带「不带成交理由」），不再带判定顺序，免得脚本、选题提示词变长
    for (const [board, p] of Object.entries(prompts())) if (!/^选题(流量型|人设型)$/.test(board)) expect(p, board).toContain(ROLE_JUDGE_ORDER);
  });

  it('创作方向、内容规划带精简口径和完整的大流量标准，不再只有一行三句', () => {
    const all = prompts();
    for (const board of ['创作方向', '内容规划']) {
      expect(all[board], board).toContain(roleView('planning'));
      expect(all[board], board).toContain(BIG_TRAFFIC_STANDARD);
    }
  });

  it('选题：按配比用 topic 视图，单一目的用 roleBrief；三类各自的给谁看都在', () => {
    const all = prompts();
    expect(all.选题按配比).toContain('### 三类视频（全站统一口径）');
    for (const r of CONTENT_ROLE_LIST) expect(all.选题按配比, r).toContain(ROLE_SPECS[r].audience);
    expect(all.选题流量型).toContain(roleBrief('流量型'));
    expect(all.选题人设型).toContain(roleBrief('人设型'));
  });

  it('10-21 冻结版的旧说法不再出现在任何板块', () => {
    for (const [board, p] of Object.entries(prompts())) for (const old of OLD_1021) expect(p, `${board}：${old}`).not.toContain(old);
  });

  it('tool-first-1021 不再导出三类视频说明，只留两套打法、元素句式和 36 计清单', () => {
    const names = Object.keys(toolFirst);
    for (const gone of ['rolesGuide1021', 'roleBrief1021', 'KEPT_RULES_1021']) expect(names).not.toContain(gone);
    for (const kept of ['ROUTES_GUIDE_1021', 'viralElementPrompt1021', 'tacticIndex1021']) expect(names).toContain(kept);
  });

  it('lib 里别处不再自己写三类视频的定义或 10-21 的旧说法（扫描自证非空转）', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name)) files.push(p);
      }
    };
    walk(path.join(process.cwd(), 'lib'));
    expect(files.length).toBeGreaterThan(100);
    const offenders = files
      .filter((f) => !f.endsWith(path.join('lib', 'content-roles.ts')))
      .filter((f) => {
        const src = stripComments(fs.readFileSync(f, 'utf8'));
        return OLD_1021.some((old) => src.includes(old)) || src.includes('大流量的判断标准：从出发点（');
      })
      .map((f) => path.relative(process.cwd(), f));
    expect(offenders).toEqual([]);
  });

  it('月度复盘的大流量标准和判定顺序从 content-roles 取', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'lib/monthly-review.ts'), 'utf8');
    expect(src).toMatch(/\$\{BIG_TRAFFIC_STANDARD\}/);
    expect(src).toMatch(/\$\{ROLE_JUDGE_ORDER\}/);
  });
});

describe('三类视频口径统一：标准内容', () => {
  it('大流量标准写进「入口大众、落点回到用户群体」', () => {
    expect(BIG_TRAFFIC_STANDARD).toContain('入口要大众');
    expect(BIG_TRAFFIC_STANDARD).toContain('落点回到这个号的用户群体');
  });

  it('判定顺序：先成交理由，再这个人，最后跟自己有关；改结尾不改归类', () => {
    const a = ROLE_JUDGE_ORDER.indexOf('成交理由');
    const b = ROLE_JUDGE_ORDER.indexOf('记住的是不是这个人');
    const c = ROLE_JUDGE_ORDER.indexOf('跟自己有关的东西');
    expect(a).toBeGreaterThanOrEqual(0);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    expect(ROLE_JUDGE_ORDER).toContain('改结尾，不改归类');
    expect(rolesGuide()).toContain(ROLE_JUDGE_ORDER);
    expect(roleInferRule('review')).toContain(ROLE_JUDGE_ORDER);
  });

  it('流量型的结构例子里没有街头采访、整蛊、地域差异（36 计清单里还在）', () => {
    const s = ROLE_SPECS.流量型.structures.join('\n');
    expect(s).not.toMatch(/街头采访|整蛊|地域差异/);
    expect(toolFirst.tacticIndex1021()).toContain('街头采访');
  });
});

describe('三类视频口径统一：长度预算（f0600c1 实测：rolesGuide 3906、rolesGuide1021 2787、roleBrief 流量型 954、roleInferRule review 512）', () => {
  it('各视图不超预算', () => {
    expect(roleView('planning').length).toBeLessThanOrEqual(900);
    expect(roleView('topic').length).toBeLessThanOrEqual(1300);
    expect(rolesGuide().length).toBeLessThanOrEqual(3906 + 150);
    expect(roleInferRule('review').length).toBeLessThanOrEqual(512 + 200);
    for (const r of CONTENT_ROLE_LIST) expect(roleBrief(r).length, r).toBeLessThanOrEqual(954);
  });
});
