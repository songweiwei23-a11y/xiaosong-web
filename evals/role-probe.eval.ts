// 三类视频口径统一的探针（2026-11-22，docs/design/three-video-types-unify-plan.md 阶段 D）：只构造提示词，不调模型。
// 内容规划、创作方向、选题（按配比、不从方向带过去）这三处的三类视频说明改了，这里按同一份测评档案把三处提示词拼出来，
// 写成 evals/ab-replay.eval.ts 认的格式（<档案>/<节点>.prompt.txt + .search.txt）。旧代码、新代码各跑一遍到两个目录，
// 再用 ab-replay 交替发出去（同一时段，见记忆「新旧对照要同时段跑」）。
//
// 环境变量：PROBE_OUT（输出目录，必填）、PROBE_PROFILES（档案编号，逗号分隔，默认 A,F）
// 用法：PROBE_OUT=... npx vitest run --config vitest.eval.config.ts evals/role-probe.eval.ts
import fs from 'node:fs';
import { it } from 'vitest';
import { buildProfileSummary } from '@/lib/profile-summary';
import { buildContentPlanPrompt } from '@/lib/content-plan';
import { mixPromptBlock, resolveMix } from '@/lib/content-mix';
import { buildDirectionPrompt } from '@/lib/direction';
import { buildTopicBoardQuery } from '@/lib/boards/topic-query';
import { buildSearchQuery } from '@/lib/search-query';
import { timeAnchor } from '@/lib/time-anchor';
import { profileFactsBlock, factGuardTail, userDonts } from '@/lib/fact-guard';
import { hostFirstBlock } from '@/lib/host-first';
import { pickIndustries, type EvalIndustry } from './fixtures/profiles';

const TASK: Record<string, string> = { '07-内容规划': '内容规划', '08-创作方向': '创作方向', '09-选题': '选题策划' };

/** 线上服务端补的几段（app/api/dify/stream/route.ts）：时间锚、档案事实、别把设想写成真事、出镜人自己讲 */
const serverTail = (ind: EvalIndustry, q: string) =>
  q + '\n\n' + timeAnchor() + profileFactsBlock(ind.profile as never) + factGuardTail(userDonts([])) + hostFirstBlock([]);

it('三类视频口径探针：构造提示词', () => {
  const OUT = process.env.PROBE_OUT;
  if (!OUT) return;
  for (const ind of pickIndustries(process.env.PROBE_PROFILES ?? 'A,F')) {
    const summary = buildProfileSummary(ind.profile as never);
    const mix = resolveMix(ind.profile, null, '');
    const creatorContext = { profile: ind.profile, positioning: null, dealReasons: [] } as never;
    const prompts: Record<string, string> = {
      '07-内容规划': buildContentPlanPrompt({ lastMonth: '', recordedLastMonth: null, count: 12, focus: [], events: '', notes: '', resolved: mix, profileSummary: summary, industry: ind.name } as never),
      '08-创作方向': buildDirectionPrompt({ purposes: ['store', 'trust'], formats: ['any'], mixBlock: mixPromptBlock(mix, { count: 8 }), count: 8, depth: 'quick', profileSummary: summary, industry: ind.name } as never),
      '09-选题': buildTopicBoardQuery({
        creatorContext, selectedProfile: ind.profile as never, positioningForCtx: null, topicCount: 6,
        topicType: '选题（流量型、人设型、变现型按配比搭配）', topicRole: '按配比', mode: 'quick', sourceReference: '', sourceFrom: '',
        incomingSetup: null, keyword1: '', keyword2: '', keyword3: '', personalRequirement: '', currentSettings: {}, accountStage: '',
        fansLevel: '', avgViewsInput: '', selectedPlatforms: ['抖音'], selectedTracks: [], selectedContentTypes: [], selectedStyles: [],
        positioningExtra: '', selectedElements: [], dealReasonLabels: [], benchmarkAccounts: '', viralCases: '', difficulty: '中等创意',
        withHook: true, tactic: '', route: '两种都出', routeExplicit: false, resolvedMix: mix, quickTopics: false,
      } as never).query,
    };
    const dir = `${OUT}/${ind.code}`;
    fs.mkdirSync(dir, { recursive: true });
    for (const [node, built] of Object.entries(prompts)) {
      fs.writeFileSync(`${dir}/${node}.prompt.txt`, serverTail(ind, built), 'utf8');
      fs.writeFileSync(`${dir}/${node}.search.txt`, buildSearchQuery(TASK[node], { taskType: TASK[node] }, built), 'utf8');
    }
    console.log(`${ind.code} ${ind.name}：${Object.entries(prompts).map(([n, p]) => `${n} ${p.length}字`).join('，')}`);
  }
});
