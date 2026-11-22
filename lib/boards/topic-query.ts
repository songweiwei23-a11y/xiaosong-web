import type { HandoffPayload } from '@/lib/handoff';
import { carriesScript, carriedIntent, intentBlock, continuationRules, isTopicDirectionSource } from '@/lib/creation-continuation';
import { VIRAL_ELEMENTS, viralElementById, elementsFitting, elementsPerTopic, industryKeysOf, elementStackRule, elementFieldFormat } from '@/lib/viral-elements';
import { viralElementPrompt1021 as viralElementPrompt } from '@/lib/tool-first-1021';
import { businessLines } from '@/lib/profile-summary';
import { tacticBrief, tacticsBlockedBy } from '@/lib/growth-standards';
import { tacticByName } from '@/lib/growth-tactics';
import { roleBrief, roleView, type ContentRole } from '@/lib/content-roles';
import { mixPromptBlock, type ResolvedMix } from '@/lib/content-mix';
import { taboosPromptBlock } from '@/lib/taboos';
import { type CreativeRoute } from '@/lib/creative-routes';
import { SCRIPT_STRUCTURE_NAMES } from '@/lib/tactic-mix';
// 2026-10-29 回到 10-21 的「工具 + 直接创作」：两套打法、36 计清单、爆款元素句式用冻结的 10-21 原文。
// 2026-11-22 产品方：三类视频是什么不再用 10-21 版，和全站统一用 lib/content-roles（roleView / roleBrief），选题其他写法不动
import { ROUTES_GUIDE_1021 as ROUTES_GUIDE, tacticIndex1021 as tacticIndex } from '@/lib/tool-first-1021';
import { topicSourceRules, topicDesignStandards, topicRoutePrompt, topicDesignFinalCheck, topicPreferredTactic } from '@/lib/topic-design';
import { directionRouteCards, directionStructureRule, routeFields, FOUR_ONLY_TOPIC_RULE } from '@/lib/script-route';
import { fourScriptOfStructure, creationSettingsBlock, resolveCreationSettings, mergeCreationSettings, normalizeCreationReasons, REVIEW_SCRIPT_TYPES, scriptTypeForLabel, isPlanningFourOnlyPolicy, type CreationSettings } from '@/lib/creation-settings';
import { buildContextBlock, describeExecutionConstraints, describeRestrictions, type CreatorContext, type CreatorProfile } from '@/lib/creator-context';

/**
 * 选题板块的查询拼装。选题页面和开物助理共用这一份，保证两边给模型的提示词一致。
 *
 * 页面负责收集状态（选了哪些平台、赛道、打法、档案等），拼装的逻辑全在这里。
 * 「这批选题用了哪种配比」会回传给页面展示（页面自己决定怎么显示）。
 */

export interface TopicBoardInput {
  creatorContext: CreatorContext;
  selectedProfile: CreatorProfile | null;
  positioningForCtx: CreatorContext['positioning'];
  topicCount: number;
  topicType: string;
  topicRole: '按配比' | ContentRole;
  mode: string;
  sourceReference: string;
  sourceFrom: string;
  incomingSetup: HandoffPayload | null;
  keyword1: string;
  keyword2: string;
  keyword3: string;
  personalRequirement: string;
  currentSettings: CreationSettings;
  accountStage: string;
  fansLevel: string;
  avgViewsInput: string;
  selectedPlatforms: string[];
  selectedTracks: string[];
  selectedContentTypes: string[];
  selectedStyles: string[];
  positioningExtra: string;
  selectedElements: string[];
  /** 选中的成交理由（已经换成名称） */
  dealReasonLabels: string[];
  benchmarkAccounts: string;
  viralCases: string;
  difficulty: string;
  withHook: boolean;
  tactic: string;
  route: CreativeRoute;
  routeExplicit: boolean;
  resolvedMix: ResolvedMix;
  quickTopics: boolean;
}

export interface TopicBoardQuery {
  /** 发给 /api/dify/stream 的完整提示词（已经带上创作设置） */
  query: string;
  /** 这批选题按配比用的分配（页面展示用；不是按配比时为 null） */
  mixUsed: { resolved: ResolvedMix; count: number } | null;
}

  export interface TopicSettingsInput {
  keyword1: string;
  personalRequirement: string;
  sourceReference: string;
  selectedPlatforms: string[];
  selectedTracks: string[];
  selectedContentTypes: string[];
  selectedStyles: string[];
  selectedElements: string[];
  /** 页面上勾选的成交理由（id） */
  selectedDealReasons: string[];
  topicRole: '按配比' | ContentRole;
  topicCount: number;
  tactic: string;
  /** 从原内容带过来的设置（没有就是空对象） */
  autoSettings: CreationSettings;
  creatorContext: CreatorContext | null;
  directionSeed?: boolean;
  route?: CreativeRoute;
  routeExplicit?: boolean;
}

/**
 * 方向卡已选定的结构属于这条创作链：选题必须继承，不能再把它降级为可选“参考”。
 * 只清掉与选题逐条设计无关的局部展示设置；结构、目的、元素和成交理由保留。
 */
export function topicSettingsFromDirection(settings: CreationSettings): CreationSettings {
  const result = { ...settings };
  if (isPlanningFourOnlyPolicy(result.routePolicy)) {
    delete result.tactic;
  }
  delete result.openingLine;
  delete result.openingCards;
  delete result.hookType;
  delete result.focusContent;
  delete result.workingScript;
  return result;
}

/**
 * 选题板块的创作设置。选题页面和开物助理都用这一个算法，同样的输入得到同样的设置。
 */
export function topicCreationSettings(input: TopicSettingsInput): CreationSettings {
  const carriedSettings = input.directionSeed ? topicSettingsFromDirection(input.autoSettings) : input.autoSettings;
  const fourOnly = input.directionSeed && isPlanningFourOnlyPolicy(carriedSettings.routePolicy);
  // 用户在本轮改路由时，不能把方向卡自动带来的另一派字段继续塞进请求。
  // 之后只由当前页面的路线、内容类型或指定的某一计决定。
  const autoSettings = input.routeExplicit
    ? (() => {
        const cleared = { ...carriedSettings };
        delete cleared.tactic;
        delete cleared.structure;
        delete cleared.scriptType;
        return cleared;
      })()
    : carriedSettings;
  const explicitlyChangedRoute = Boolean(input.routeExplicit) && !fourOnly;
  const inheritedRoute = input.directionSeed && !explicitlyChangedRoute ? directionRouteCards(input.sourceReference)[0]?.route : undefined;
  const inherited = inheritedRoute ? routeFields(inheritedRoute.key) : null;
  const settings = mergeCreationSettings(autoSettings, {
    topic: input.keyword1,
    direction: input.directionSeed ? undefined : input.personalRequirement,
    platform: input.selectedPlatforms[0],
    industry: input.selectedTracks.join('、'),
    scriptType: inheritedRoute?.school === 'four'
      ? fourScriptOfStructure(inherited?.structure)?.scriptType
      : REVIEW_SCRIPT_TYPES[autoSettings.scriptType!] === input.selectedContentTypes[0]
        ? autoSettings.scriptType
        : scriptTypeForLabel(input.selectedContentTypes[0]),
    structure: inheritedRoute?.school === 'four' ? inherited?.structure : undefined,
    style: input.selectedStyles.join('、'),
    purpose: input.topicRole === '按配比' ? undefined : input.topicRole,
    elements: input.selectedElements,
    topicCount: input.topicCount,
    tactic: fourOnly ? undefined : inheritedRoute?.school === 'tactic' ? inherited?.tactic : input.tactic,
    dealReasons: normalizeCreationReasons([...autoSettings.dealReasons || [], ...input.selectedDealReasons]),
  });
  if (inheritedRoute?.school === 'four') delete settings.tactic;
  if (inheritedRoute?.school === 'tactic') {
    delete settings.structure;
    delete settings.scriptType;
  }
  return resolveCreationSettings({
    from: '选题策划',
    sourceContent: input.directionSeed ? '' : input.sourceReference || input.keyword1 || input.personalRequirement,
    settings,
  }, input.creatorContext);
}

export const extractRelevantPositioningInfo =(fullContent: string): string => {
    if (!fullContent) return '';
    
    const lines = fullContent.split('\n');
    let relevantContent = '';
    let skipSection = false;
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      
      // 需要跳过的章节（对选题策划无用）
      if (
        line.includes('15天') || 
        line.includes('冷启动') ||
        line.includes('执行计划') ||
        line.includes('Day ') ||
        line.includes('第1-') ||
        line.includes('第2-') ||
        line.includes('第3-') ||
        line.includes('变现路径') ||
        line.includes('时间节点') ||
        line.includes('数据指标') ||
        line.includes('发布时间') ||
        line.includes('具体操作') ||
        line.includes('内容战略矩阵') ||
        line.includes('人设IP完整设计') ||
        line.includes('对标账号参考') ||
        line.includes('参考账号') ||
        line.includes('视觉呈现设计') ||
        line.includes('视觉呈现（') ||
        line.includes('话术风格设计') ||
        line.includes('独特记忆点') ||
        line.includes('内容配比') ||
        line.includes('内容方向与配比') ||
        line.includes('流量型') ||
        line.includes('变现型') ||
        line.includes('人设型') ||
        line.includes('拍摄方向') ||
        line.includes('拍摄目的') ||
        line.includes('占比') ||
        line.includes('发布节奏') ||
        line.includes('差异化卖点') ||
        line.includes('执行清单') ||
        line.includes('具体执行') ||
        line.includes('检查清单') ||
        line.includes('判断标准') ||
        line.includes('优化建议') ||
        line.includes('核心人设标签') ||
        line.includes('人设三要素') ||
        line.includes('妆容设计') ||
        line.includes('穿搭设计') ||
        line.includes('拍摄场景') ||
        line.includes('主场景') ||
        line.includes('辅助场景') ||
        line.includes('道具：') ||
        line.includes('主赛道') ||
        line.includes('副赛道') ||
        line.includes('方向1：') ||
        line.includes('方向2：') ||
        line.includes('方向3：') ||
        line.includes('方向4：') ||
        line.includes('方向5：') ||
        line.includes('选题公式') ||
        line.includes('脚本类型') ||
        line.includes('卖点1：') ||
        line.includes('卖点2：') ||
        line.includes('卖点3：') ||
        line.includes('如何体现？') ||
        line.includes('视频中的呈现') ||
        line.includes('画面**：') ||
        line.includes('话术**：') ||
        line.includes('底妆：') ||
        line.includes('眼妆：') ||
        line.includes('口红：') ||
        line.includes('上衣：') ||
        line.includes('下装：') ||
        line.includes('配色：') ||
        line.includes('测试出') ||
        line.includes('至少产出') ||
        line.includes('收到第') ||
        line.includes('适合方向判断') ||
        line.includes('最适合方向') ||
        line.includes('支撑理由') ||
        line.includes('3个支撑理由') ||
        line.includes('个支撑理由')
      ) {
        skipSection = true;
        continue;
      }
      
      // 遇到新的章节标题，检查是否在黑名单中
      if (line.startsWith('##') || line.startsWith('###')) {
        // 如果章节标题在黑名单中，保持skipSection=true
        if (line.includes('内容方向与配比') || 
            line.includes('内容配比') ||
            line.includes('拍摄方向') ||
            line.includes('执行计划') ||
            line.includes('流量型') ||
            line.includes('变现型')) {
          skipSection = true;
        } else {
          skipSection = false;
        }
      }
      
      // 需要保留的章节（对选题策划有用）
      if (
        line.includes('账号定位') ||
        line.includes('目标人群') ||
        
        line.includes('差异化') ||
        line.includes('选题方向') ||
        line.includes('内容风格') ||
        line.includes('核心价值')
      ) {
        skipSection = false;
      }
      
      // 如果不在跳过区域，保留内容
      if (!skipSection && line.trim() !== '') {
        relevantContent += line + '\n';
      }
    }
    
    // 如果提取失败，返回前500字符作为摘要
    if (relevantContent.trim().length < 50) {
      return fullContent.substring(0, 500) + '...';
    }
    
    return relevantContent.trim();
  };

export function buildTopicBoardQuery(input: TopicBoardInput): TopicBoardQuery {
  const {
    creatorContext,
    selectedProfile,
    positioningForCtx,
    topicCount,
    topicType,
    topicRole,
    mode,
    sourceReference,
    sourceFrom,
    incomingSetup,
    keyword1,
    keyword2,
    keyword3,
    personalRequirement,
    currentSettings,
    accountStage,
    fansLevel,
    avgViewsInput,
    selectedPlatforms,
    selectedTracks,
    selectedContentTypes,
    selectedStyles,
    positioningExtra,
    selectedElements,
    dealReasonLabels,
    benchmarkAccounts,
    viralCases,
    difficulty,
    withHook,
    tactic: pageTactic,
    route,
    routeExplicit,
    resolvedMix,
    quickTopics,
  } = input;

      const topicContext = buildContextBlock(
        {
          profile: selectedProfile ?? null,
          positioning: positioningForCtx,
          dealReasons: [],
          // 数据回流：这个号发出去的真实数据，出选题时参考（lib/performance）
          performance: creatorContext.performance,
          // 行业建议（药方）：选题也要照它来，不然存过的药方在选题页上等于没有（2026-10-19 发现）
          advice: creatorContext.advice,
          adviceAt: creatorContext.adviceAt,
          adviceStale: creatorContext.adviceStale,
          // 内容定位的系列清单：选题只能从这里的系列里选（lib/context-manifest 的 deep=content）
          contentPositioning: creatorContext.contentPositioning,
          // 作品概况（含账号诊断、月度复盘的策略卡）和「已经做过」避重清单（2026-11-08）：
          // 原来这里没带 workInsight，诊断说「同步给选题」其实没到选题
          workInsight: creatorContext.workInsight,
          doneList: creatorContext.doneList,
        },
        'topic'
      );
      const customModeContext = selectedProfile
        ? describeRestrictions(selectedProfile)
        : '';

      let mixUsed: { resolved: ResolvedMix; count: number } | null = null;
      let query = `【工作任务】生成${topicCount}条${topicType}\n\n`;
      /*
       * 带着内容来的：这份内容是这批选题的出发点，放在最前面、说清楚是硬要求（2026-10-05）。
       * 原来它夹在配比、36 计清单中间，后面还有「结合当前热点」「个人要求：所有选题必须围绕大方向」，
       * 模型按大方向另编了一批故事，和带过来的脚本不相干
       */
      const sourced = Boolean(sourceReference.trim());
      const hasScript = carriesScript(incomingSetup);
      const directionSeed = sourced && !hasScript && isTopicDirectionSource(sourceFrom || incomingSetup?.from, sourceReference);
      // 新内容规划、创作方向带来的方向：全链只用四大脚本，页面残留的计名和改路线都不生效。
      const fourOnlyChain = directionSeed && isPlanningFourOnlyPolicy(currentSettings.routePolicy);
      const tactic = fourOnlyChain ? '' : pageTactic;
      const fromDirection = directionSeed || (!hasScript && !sourced && Boolean(tacticByName(tactic)));
      const structureRule = directionSeed && (!routeExplicit || fourOnlyChain)
        ? directionStructureRule(sourceReference) || (fourOnlyChain ? FOUR_ONLY_TOPIC_RULE : '')
        : '';
      if (sourced) {
        const intent = directionSeed ? '' : intentBlock(carriedIntent(incomingSetup));
        query += `【这批选题从带来的内容出发】🚨 最重要，压过下面所有设置\n`;
        if (directionSeed) {
          query += `围绕选定的方向、素材范围和视频目的，拓展成 ${topicCount} 条各自成立的选题。每条按自己的问题和可拍素材设计，不逐条照着方向卡的示例写。\n`;
        } else if (hasScript) {
          query += `下面是编导从「${sourceFrom || '前一步'}」带过来的一条脚本。${topicCount} 条选题每一条都必须直接取材于这条脚本里的具体人物、事件、场景、细节、对话或观点，同时守住原方向的思路和目的，比如：\n`;
          query += `- 同一件事换一个角度、换一个人的视角讲\n- 把其中一个细节、一句对话放大成一条\n- 拆成前因、经过、后续，做成系列\n- 把里面的观点或做法单独拿出来讲透\n`;
          query += `不许只沿用大方向、系列名或账号定位，另编和这条脚本无关的新故事；也不要通用的行业选题。\n`;
        } else {
          query += `下面是编导从「${sourceFrom || '前一步'}」带过来的创作参考。${topicCount} 条选题都必须按它的方向、核心思路和目的来设计。只有用户明确选定的核心取材方式才作为拍法约束。\n`;
          query += `- 它写了目的，每条选题的目的就从这里面选，不出别的目的\n`;
          query += `不许借这个方向的名头，出和它的核心思路无关的选题；也不要通用的行业选题。\n`;
        }
        query += `下面的配比、打法、爆款元素都在这个范围里用。\n\n`;
        query += `${topicSourceRules(hasScript, directionSeed)}\n\n`;
        if (intent) query += `${intent}\n`;
        query += `${sourceReference}${continuationRules('topic')}\n\n`;
      }
      query += `${topicDesignStandards({ source: sourceReference, direction: personalRequirement, userIntent: currentSettings.userIntent || (directionSeed ? '' : [keyword1, keyword2, keyword3].filter(Boolean).join('、')), directionSeed })}\n\n`;
      query += `🚨 核心原则：可落地、易执行\n`;
      query += describeExecutionConstraints(selectedProfile ?? null) + `\n`;
      query += `- 真实性：基于真实场景，不能天马行空或过度夸张\n\n`;

      // 模式说明
      if (mode === "quick") {
        query += `【模式】⚡ 快速模式（使用已保存的档案和定位）\n\n`;
        // 档案和定位统一由 buildContextBlock 拼。原来这里是手写的 15 行「- 字段：值」，
        // 有两个毛病：一是漏掉了「绝对不能说」这条硬禁忌；二是没值时输出一片
        // 「未设置」，等于花 token 告诉模型"我不知道"。
        if (topicContext) query += topicContext + `\n\n`;
      } else {
        query += `【模式】🎨 自定义模式（手动填写）\n\n`;
        // 自定义模式下平台、赛道、阶段这些用户自己填了，以他填的为准。
        // 但禁忌和拍摄条件表单里根本没问——不带上的话，
        // 「全网最便宜不能说」会因为换了个模式就凭空消失
        if (customModeContext) query += customModeContext + `\n\n`;
      }

      // 基础信息
      query += `【基础信息】\n`;
      if (accountStage) query += `- 账号阶段：${accountStage}\n`;
      if (fansLevel) query += `- 粉丝级别：${fansLevel}\n`;
      if (avgViewsInput) query += `- 平均播放量：${avgViewsInput}\n`;
      if (selectedPlatforms.length > 0) query += `- 平台：${selectedPlatforms.join('、')}\n`;
      if (selectedTracks.length > 0) query += `- 赛道：${selectedTracks.join('、')}\n`;
      if (mode !== 'quick' && selectedProfile) {
        const biz = businessLines(selectedProfile as never);
        if (biz.length) query += `- 经营品类（档案里每一个都在卖，这批选题里轮流出现；单条不用同框）：${biz.join('、')}\n`;
      }
      if (selectedContentTypes.length > 0) query += `- 内容类型：${selectedContentTypes.join('、')}\n`;
      // 脚本类型分配（如果选择了内容类型）
      if (selectedContentTypes.length > 0) {
        query += `\n【脚本类型约束】🎬 重要！必须严格遵守\n`;
        query += `用户选择了 ${selectedContentTypes.length} 种脚本类型，生成的 ${topicCount} 条选题必须按以下分配：\n`;
        
        // 计算平均分配
        const countPerType = Math.floor(topicCount / selectedContentTypes.length);
        const remainder = topicCount % selectedContentTypes.length;
        
        selectedContentTypes.forEach((type, index) => {
          const count = countPerType + (index < remainder ? 1 : 0);
          query += `- ${type}：${count}条\n`;
        });
        
        query += `\n⚠️ 每条选题必须明确标注使用的脚本类型！\n`;
        query += `⚠️ 严格按照上述数量分配，不得超出或减少！\n`;
        query += `\n💡 脚本类型不等于目的：同一种脚本可以做不同目的——泛知识是流量型、专业难题是变现型；\n`;
        query += `讲自己的成长是人设型、讲帮客户做成的事是变现型。每条先定目的，再按目的选结构。\n\n`;
      }
      if (selectedStyles.length > 0) query += `- 风格：${selectedStyles.join('、')}\n`;
      if (positioningExtra) {
        // 再次过滤，确保不包含内容配比等执行层信息
        const filteredExtra = extractRelevantPositioningInfo(positioningExtra);
        // 定位现在是完整摘要而非 300 字残片，多行内容挂在「- 」后面会
        // 破坏列表结构，模型容易把后续行读成并列的基础信息，所以单独成段
        query += `\n【账号定位】\n${filteredExtra}\n`;
        query += `⚠️ 以上是这个账号已经确定的定位，生成的每条选题都必须符合它，不能偏离赛道和目标人群。\n`;
      }
      query += `\n`;

      /*
       * 爆款元素连句式一起发。
       *
       * 原来这里只发名字（「- 八大爆款元素：成本、人群」），模型拿到的是
       * 两个词，出来的选题跟这套方法没什么关系。真正有用的是原文那些
       * 固定句式——「贬值最快的X」「外行人绝对不知道的X」，
       * 模型套上去就能直接出选题。
       */
      const industryKeys = industryKeysOf(selectedProfile);
      const fit = elementsFitting(selectedElements.length ? selectedElements : VIRAL_ELEMENTS.map((e) => e.id), industryKeys);
      const fitNames = fit.ids.map((id) => viralElementById(id)?.name.replace(/选题$/, '') ?? id);
      const droppedNames = fit.dropped.map((id) => viralElementById(id)?.name ?? id);
      const perTopic = Math.min(elementsPerTopic(difficulty), fit.ids.length);
      const elementBlock = fromDirection
        ? (fitNames.length ? `【可用的爆款元素】${fitNames.join('、')}。${perTopic >= 2 ? '每条选一个主元素和一个辅元素，都要能用实际素材兑现。' : '每条选择一个能用实际素材兑现的主元素。'}先找观众值得看的具体问题与动作，再写标题。整批素材允许时用至少三类主元素。` : '')
        : viralElementPrompt(fit.ids);
      if (elementBlock) {
        query += `${elementBlock}\n\n`;
      }
      // 创意档位决定每条叠几个元素（2026-11-21：高创意 2 个叠加，中等、容易 1 个）
      if (fitNames.length) query += `【这批的爆款元素用法｜${difficulty}】\n${elementStackRule(perTopic)}\n\n`;
      
      /*
       * 这批选题的目的。原来是二选一：勾了成交理由就是"变现选题"，没勾就是
       * "大流量选题，不考虑转化"——人设型整个没有，而且流量型被写成了"纯粹为了播放量"，
       * 涨来的都是泛粉。现在按三种视频来，定义全站只有 lib/content-roles 一份。
       */
      if (industryKeys.length) {
        query += `【本档案行业适用的爆款元素】${fitNames.join('、')}`;
        query += droppedNames.length ? `。${droppedNames.join('、')}不适用于这个行业，不要用\n\n` : `\n\n`;
      }
      const dealReasonsText = dealReasonLabels.join('、');
      if (topicRole === '按配比') {
        /*
         * 原来是一句"按上面账号定位里定好的配比分配"——配比只在定位文字里，模型每次理解不一样，
         * 也没人核对。现在由 lib/content-mix 算出确定的条数（档案设置 / 这次临时改的 / 系统按阶段推荐）
         */
        query += `\n【这批选题的目的】流量型、人设型、变现型按配比搭配\n\n`;
        query += `${mixPromptBlock(resolvedMix, { count: topicCount })}\n\n`;
        if (!directionSeed) query += `${roleView('topic', fitNames.length ? fitNames : undefined)}\n\n`;
        mixUsed = { resolved: resolvedMix, count: topicCount };
      } else {
        mixUsed = null;
        query += `\n【这批选题的目的】全部是${topicRole}\n\n${directionSeed ? '' : roleBrief(topicRole, fitNames.length ? fitNames : undefined) + '\n\n'}`;
      }
      if (topicRole === '流量型') {
        // 举例从同一份数据取，别再手写——上一版写的「反差」原文里根本没有（叫「对立选题」）
        query += `- 流量型的核心手段：八大爆款元素（${VIRAL_ELEMENTS.slice(0, 4).map((e) => e.name).join('、')}等）+ 扩大覆盖（用大众入口承载专业）\n`;
        query += `- 覆盖要广，但人群要对——垂直是人群垂直：选这个号的目标人群也关心的话题，不是随便什么热闹都蹭\n\n`;
      }
      if (topicRole === '人设型' && directionSeed) {
        query += '- 人设型要让观众通过当事人的真实行为了解他。每条挖掘一个值得拍的判断、做法或处事细节，从档案和能核实的素材取材。按每条内容选叙述视角和拍法。\n\n';
      } else if (topicRole === '人设型') {
        query += `- 人设型的逻辑：让人记住你、信你这个人（深度信任），也让消费者对你这个人产生兴趣、喜欢你。先看档案，定一两个要让人记住的性格、人品或举动，以及支撑它的真实经历（成长、职业、与客户家人员工的相处、价值边界）；用具体行为拍出来；故事、观点、过程都可以，不局限于某个脚本；不带成交理由，素材不编造。说话的是出镜人本人（店主、主理人）：标题用第一人称，「我」「我们」讲她自己做了什么、决定了什么、在意什么，口吻像她对镜头说话，不写成旁白，也不写成顾客的故事；6 条标题都是她在讲，但句子的开头要错开，不都以「我」起头（有的从一件事、一句客人的话或一个动作起头）；6 条各讲她的一个不同特质维度（专业判断、对顾客的耐心、对小事的认真、价值边界、处事分寸、对自己的要求这类，彼此不重复、不换个说法再讲一遍）；0️⃣ 视频目的里要点明让人记住她的哪一点。结构名照抄「结构例子」里的名字（如「平凡英雄」），不改字\n\n`;
      }
      if (dealReasonsText && topicRole !== '流量型' && topicRole !== '人设型') {
        query += `- 成交理由：${dealReasonsText}\n`;
        query += `⚠️ 变现型选题必须落在这些成交理由上：标题体现、内容围绕它拍、编导思路服务于它的说服力\n\n`;
      } else if (topicRole === '变现型') {
        query += `⚠️ 用户没选成交理由：从档案的核心卖点和客人常问里找出这个号的成交理由，每条变现型选题落在其中一个上\n\n`;
      }

      // 高级设置
      
      // 个人要求
      if (personalRequirement) {
        query += `\n【🎯 个人要求】\n`;
        query += `${personalRequirement}\n`;
        query += `⚠️ 重要：所有选题必须围绕上述个人要求展开，确保满足用户的具体需求！\n\n`;
      }

      query += `【高级设置】\n`;
      if (keyword1 || keyword2 || keyword3) {
        const keywords = [keyword1, keyword2, keyword3].filter(k => k);
        query += `- 关键词组合：${keywords.join(' + ')}\n`;
      }
      if (benchmarkAccounts) query += `- 竞品账号：${benchmarkAccounts}\n`;
      if (viralCases) query += `- 爆款案例：${viralCases}\n`;
      query += `- 生成数量：${topicCount}条\n`;
      query += `- 创意难度：${difficulty}\n`;
      query += perTopic >= 2
        ? `- 每条选题叠加 2 个爆款元素（主元素＋辅元素，同一件事里互相放大；素材撑不起时才只用 1 个并写明原因）\n`
        : `- 每条选题用 1 个爆款元素，做足这一个\n`;
      query += `- 开头钩子：${withHook ? '✅ 需要生成3秒钩子' : '❌ 不需要'}\n\n`;
      
      // 明确输出格式要求
      // 拍法。放在输出格式之前，让这条约束离"开始写"最近。
      // 打法决定的是形式不是内容：同一条选题用「反向操作」和用「情境还原」
      // 是两条完全不同的片子，所以它必须影响每一条选题的拍摄思路。
      if (structureRule) {
        query += structureRule + '\n\n';
      } else if (tactic) {
        const brief = tacticBrief(tactic);
        if (brief) {
          query += `【本批选题的拍法】🎬 方向参考\n\n`;
          const method = tacticByName(tactic);
          query += fromDirection && method
            ? `本轮方向参考：${method.name}。执行边界：${method.limit}。围绕它找可拍素材，各条独立设计看点和内容推进。\n\n`
            : `${brief}\n\n`;
        }
      } else {
        // 没整批指定某一计：按用户选的路子分配，36 计连公式一起给，只给计名模型不知道怎么拍
        const preferred = directionSeed ? undefined : topicPreferredTactic({ source: sourceReference, direction: personalRequirement, explicit: routeExplicit });
        query += `${topicRoutePrompt({ route, count: topicCount, sourced, explicit: routeExplicit, directionSeed })}\n\n`;
        if (preferred) {
          query += `【承接原拍法】本轮所有选题只用${preferred}，差异来自问题、证据与追问。\n${tacticBrief(preferred)}\n\n`;
        } else if (!directionSeed) query += `${ROUTES_GUIDE}\n\n`;
        if (!preferred && route !== '四大脚本') {
          const blocked = tacticsBlockedBy(
            [selectedProfile?.content_restrictions, selectedProfile?.avoid_content, selectedProfile ? taboosPromptBlock(selectedProfile) : ''].filter(Boolean).join('\n')
          );
          // 37 计全部给：目的只是排序提示（【最适合的目的】），不按目的筛掉任何一计（2026-10-31）
          query += `${tacticIndex({ exclude: blocked, namesOnly: directionSeed })}\n\n`;
          if (blocked.length) query += `⛔ 这几计和账号禁忌冲突，已从清单拿掉，不要用：${blocked.join('、')}\n\n`;
        }
      }

      // 裂变法则：无论走哪个分支都要加
      if (!tactic) {
        query += `\n【🌱 方向裂变法则】从同一个地基裂变出完全不同的选题\n\n`;
        query += `⚠️ 每条选题必须从不同维度裂变，避免模板化：\n\n`;

        query += `1️⃣ **认知维度** - 每条换一个意外点：认知缺口/反认知/冷知识/身份反差\n`;
        query += `2️⃣ **情绪维度** - 每条换一种钩子：好奇/震惊/共鸣/焦虑/爽感（不能10条都是"震惊"）\n`;
        query += `3️⃣ **冲突维度** - 每条换一种戏剧性：文化冲突/认知冲突/身份冲突/利益冲突\n`;
        query += `4️⃣ **场景维度** - 每条换一个具体场景：不同场景+人物组合+时间节点\n`;
        query += `5️⃣ **价值维度** - 每条换一种收获：实用避坑/谈资/认同/情感治愈/知识增量\n\n`;

        query += `🔍 **强制自检**（生成后必查）：\n`;
        query += `- 每条的爆款元素组合是否不同？\n`;
        query += `- 每条的场景是否具体且不重复？\n`;
        query += `- 标题结构是否多样？如果有3条以上标题句式相同→立即重写！\n\n`;

        query += `❌ **禁止**：10条都是"XX人去XX被XX震惊"这种只换词的模板\n`;
        query += `✅ **正确**：同一方向，但每条的元素组合、场景、人物、价值完全不同\n\n`;
      }

      query += '【选题变化】按每条真实可拍的素材设计切口。让观众看到不同的问题和证据，标题、开头和推进随内容变化。\n';
      query += sourced ? '- 新角度在带来的内容范围里找，不另外去追热点、时事\n\n' : '- 有相关的时事或流行文化时，可用于帮助观众理解本题。\n\n';

      query += `【选题三关】（小黄第17节）每条都要过：覆盖的人够不够多、给了什么明确价值、是不是比用户多一步认知\n\n`;
      query += `【输出格式要求】\n`;
      query += `每条选题必须包含以下部分：\n\n`;
      query += `## 选题X：[标题]\n\n`;
      if (sourced) query += directionSeed
        ? '**承接**：写明这条在方向范围内解决什么问题、用什么新素材。\n\n'
        : '**承接**：这条取自带来内容里的哪一处（引原文一句，或点名那个细节、那条思路）\n\n';
      query += `**0️⃣ 视频目的**\n`;
      query += `流量型 / 人设型 / 变现型，只写一个，后面一句话说为什么\n\n`;
      // 视频任务：这条脚本要完成的事，脚本页按它写（内容树的 task 字段，2026-10-30）
      query += `**视频任务**\n`;
      query += `一句话，写清这条视频要让观众做到什么（停下来、信你、点关注、来店等），要和上面的视频目的一致\n\n`;
      // 这一行的写法固定，页面要从它认出用的哪一计，带到脚本页
      query += `**🅰 打法**\n`;
      query += structureRule ? '逐字填写所承接方向的完整结构名。\n\n' : fromDirection && !routeExplicit
        ? '一句话说明如何用这一条的实际素材回答观众的问题。贴合时可以标出36计或四大脚本的标准名称。\n\n'
        : `格式：36计·第N计 计名，或 四大脚本·结构（${SCRIPT_STRUCTURE_NAMES.join(' / ')}，写全名）。写清本题里的具体动作。\n\n`;
      if (fromDirection) {
        query += `**爆款元素**：格式为${elementFieldFormat(perTopic)}。写出观众能从内容看到什么。\n\n`;
      } else if (selectedElements.length > 0) {
        // 用全名（「最差选题」而不是「最差」），和上面那段句式对得上
        const elementsText = selectedElements
          .map((id) => viralElementById(id)?.name ?? id)
          .join('、');
        query += `**1️⃣ 爆款元素**\n格式为${elementFieldFormat(perTopic)}。元素从 ${elementsText} 里选，用自己的话命题。\n\n`;
      } else {
        query += `**1️⃣ 爆款元素**\n格式为${elementFieldFormat(perTopic)}。按本条可拍素材选元素。\n\n`;
      }
      query += `**2️⃣ 开篇钩子**\n`;
      if (withHook && fromDirection) {
        query += '从本题的真实问题、物件、动作或可取得的原话起笔，写一句自然开头。未知的事实以待观察、待验证的方式写。\n\n';
      } else if (withHook) {
        query += '结合知识库设计一句能实际说出口的开头，尽快进入这条的真实问题。没有验证过的结果写成提问型开头（「到底有没有变化」），不能写「我问过/发现/没想到」的结果型开头。只写文案，不拆成三个每秒一句的口号。\n\n';
      } else {
        query += '用户本次不需要开篇钩子，不生成开头文案。\n\n';
      }
      query += `**3️⃣ 内容方向及目的（重中之重！）**\n`;
      query += `⚠️ 这是整个选题的核心，决定视频成败\n`;
      query += `- 核心内容方向：[这条视频到底要讲什么？用1句话说清楚]\n`;
      query += `- 核心问题与观众价值：[具体要弄明白什么，目标人群为什么在意]\n`;
      // 2026-11-22：原来三处都写着采访稿、受访者回答，选题被带成街头采访；默认改成出镜人自己讲、自己做（lib/host-first）
      query += `- 取材与内容推进：[出镜人要讲的真实问题、要做的演示或验证动作，真实材料怎样一步步回答问题]\n`;
      query += `- 事实边界：[哪些素材已提供，哪些需出镜人现场实测或整理；不同结果出现时如何呈现，不编别人的话]\n`;
      query += `- 关键画面（3个）：[出镜人的动作、演示或现场证据，镜头拍得到的]\n`;
      query += `- 场景设置：[在哪拍？什么环境？]\n`;
      query += `以上已经讲清观众价值，不再重复一段空泛的共鸣、焦虑或认知说明。\n\n`;
      query += `**4️⃣ 脚本结构**\n`;
      /*
       * 原来是"从 19 种结构中推荐 3 个"：解题/推荐/揭秘/案例/火车节/论证/故事/对比/清单/
       * 时间线/问答/情景剧/测评/挑战/教程/反转/盘点/采访/观察——大半是知识库里没有的
       * 通用词，而且跟这条视频的目的无关。现在从目的对应的结构里挑（知识库原文）。
       */
      query += fromDirection
        ? '写清从哪条素材开始、下一步发生什么、怎样给出能支撑结尾的证据。顺序随本题的素材变化。\n\n'
        : '沿本条已选的唯一结构展开，每步写具体问题、动作或证据。\n\n';
      query += `**5️⃣ 结尾行动指令**\n`;
      query += `只写一个，按目的来：流量型要关注或评论，人设型要关注或看主页，变现型要私信、到店或留资中的一个\n\n`;
      query += `**6️⃣ 执行要点**\n`;
      query += `按本轮已提供的人员、设备、时间与预算落地，不擅自安排全天跟拍或多人剧情。\n`;
      query += `写清素材准备、对象沟通、收声与必要注意事项，详略以实际能执行为准。\n\n`;
      
      if (topicRole !== '流量型' && topicRole !== '人设型') {
        query += `**7️⃣ 成交理由**（只有变现型选题写这一项）\n`;
        query += `- 体现的理由：[${dealReasonsText ? `从${dealReasonsText}中选1-2个` : '这个号的哪个卖点'}]\n`;
        query += `- 转化路径：[观看→互动→到店/购买，最多15字]\n\n`;
      }

      query += `---\n\n`;
      query += `\n⚠️ 核心要求（必须严格遵守）：\n`;
      query += `🎯 可落地性原则：\n`;
      query += `- 生成的选题必须100%可执行，不能天马行空\n`;
      query += describeExecutionConstraints(selectedProfile ?? null) + `\n`;
      query += `- 贴合现实：基于真实场景，不能太夸张\n\n`;
      if (sourced && !directionSeed) query += `🔗 交稿前逐条检查：这条能在带来的内容里找到出处吗？找不到就换成找得到的\n\n`;
      query += `📋 具体要求：\n`;
      if (withHook) query += fromDirection
        ? '1. 开头直接呈现这一条的看点，或提出要用实拍回答的问题。\n'
        : '1. 开篇钩子只写文案，结合知识库优化，不能先编出现场结论\n';
      else query += '1. 用户不需要开头文案，本批不生成开篇钩子\n';
      query += `2. 内容方向及目的是重中之重：核心方向一句话，用户价值要明确\n`;
      query += fromDirection
        ? '3. 每条都写「🅰 打法」，先说清这条怎么拍。使用四大脚本或36计时，保留标准名称供下一步读取。\n'
        : '3. 每条都写「🅰 打法」；用 36 计的，计名和清单一字不差，公式要落在事件上，不是只在标题提一句\n';
      query += `4. 每条只担一个目的；脚本结构和结尾行动指令都按目的来，结尾指令只要一个\n`;
      query += `5. 变现型选题必须写成交理由和转化路径（最多15字）\n`;
      // 原来「严格控制在220字以内」：把选题的内容方向、关键画面压得太薄（2026-10-06 产品方：不框死上限，先保证质量）
      query += `6. 每条把上面各项写清楚、写具体，去废话、不注水；不用为了凑短省掉关键画面和内容方向。最后不用再写总览表和「自检确认」清单（页面会自动核对），篇幅留给选题本身\n`;
      if (quickTopics && topicCount <= 3) query += `7. 用户选的是「快速 3 条」：每条简明写视频目的、打法、开篇钩子、脚本结构、核心问题与观众价值、取材与内容推进、事实边界。问题与取材须具体到能拍，事实边界说明哪些需现场核实；爆款元素、执行要点、成交理由可合成一句写在结构后面。每条 500 字以内\n`;
      query += `\n${topicDesignFinalCheck(fromDirection)}\n`;

  return { query: query + creationSettingsBlock(currentSettings, fromDirection ? 'topic' : 'chain') + (structureRule ? '\n' + structureRule : ''), mixUsed };
}
