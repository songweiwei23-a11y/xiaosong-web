import { askDify } from '@/lib/dify-task';
import { canonicalFourScriptLabels, planCardRouteIssues, planHookRepair, planRouteIssue, planningCardIssues, planningCardRepair, planningCardsOf, scheduleIssues, scheduleRowsOf, type PlanningCardIssue } from '@/lib/script-route';
import { isPlanningFourOnlyPolicy } from '@/lib/creation-settings';
import { DEFAULT_SCRIPT_SHARE, normalizeScriptShare } from '@/lib/tactic-mix';
import { checkPlan, monthlyRepairPlan, planMissingRowsRepair } from '@/lib/content-plan';
import { CONTENT_ROLE_LIST } from '@/lib/content-roles';
import type { ContentMix } from '@/lib/content-mix';
import { reviewVerificationPrompt, combinedReviewUsage, reconcileReviewSpeechStats } from '@/lib/review-verification';
import { topicQualitySummary } from '@/lib/topic-quality';
import { stackedElementCount } from '@/lib/viral-elements';
import { anchorDirectionDraft } from '@/lib/direction-topic-plan';
import { loadDoneList } from '@/lib/work-insight-load';
import { seasonMisstatements } from '@/lib/time-anchor';
import { sanitizeOutput, stripInternalLeaks } from '@/lib/output-guard';
import { keepStructureBlock, breakdownDirectionIssues, buildDirectionRepairPrompt, applyDirectionRepair, splitBreakdownResult } from '@/lib/breakdown-templates';
import { completeVideoReport } from '@/lib/video-report';
import { CHUNK_TRIGGER_CHARS, fixInChunks, mergeUsage } from '@/lib/fact-fix-chunks';
import { scriptRepairReason, buildScriptRepairPrompt, acceptScriptRepair, scriptRepairLimited, SCRIPT_REPAIR_MAX_ROUNDS, spokenStep, spokenPlaceholders, explicitBudget, trimSpokenStep } from '@/lib/script-repair';
import { holdUnsupported } from '@/lib/evidence-guard';
import { reconcileTitleCounts, hasObviousCutoff } from '@/lib/result-reconciliation';
import { unsupportedFacts } from '@/lib/quality-checks';
import { FACT_AUTO_FIX_TASKS, autoFactFixLimited, buildFactFixPrompt, fixTooBig } from '@/lib/fact-fix';
import { needsSentenceRepair, repairReality, sentenceRepairLimited } from '@/lib/reality-repair';
import { SPOKEN_COPY_TASKS } from '@/lib/script-full-copy';
import { polishScript, scriptPolishLimited, SCRIPT_POLISH_ENABLED } from '@/lib/script-polish';
import { repairYears } from '@/lib/years-repair';
import { cleanRewriteOutput } from '@/lib/canvas';
import { DETAIL_CHECK_TASKS, buildDetailCheckPrompt, parseDetailCheck } from '@/lib/detail-check';
import { SPEAKER_CHECK_TASKS, needsSpeakerCheck, buildSpeakerCheckPrompt, parseSpeakerCheck, buildSpeakerFixPrompt } from '@/lib/speaker-check';
import { boundedResultIssues, boundedRepairPrompt, pendingInterview } from '@/lib/bounded-result-check';
import type { CreationCompletion } from '@/lib/creation-quota';
import type { CreationSettings } from '@/lib/creation-settings';
import type { DirectionTopicContext, TopicAngle } from '@/lib/direction-topic-plan';
import { splitTopicSections, type TopicSection } from '@/lib/topic-library';

export interface ProcessingInput {
  body: { taskType: string; reviewMaterial?: string; personalRequirements?: string; inputs?: Record<string, unknown>; historyInput?: Record<string, unknown> };
  userId: string;
  profileId: string | null;
  query: string;
  searchQuery: string;
  creationSettings: CreationSettings;
  expectedCount?: unknown;
  boundedIntent: string;
  boundedTask: boolean;
  sourceForReview: string;
  factMaterial: string;
  personaFacts: unknown;
  topicTask: boolean;
  topicPlan: { angles: TopicAngle[] } | null;
  topicContext: DirectionTopicContext | null;
  priorTopics: TopicSection[];
  previousTopic: { topics: TopicSection[] } | null;
  requestedTopics?: number;
  directionSeed: boolean;
  generationConversationId: string;
  creativeWindow: boolean;
  rawResponse: string;
  /**
   * 创作方向、内容规划（2026-11-22）：history 是本档案近期已出的「方向名｜母题摘要」，用来挑和以前几乎一样的卡；
   * spareSeeds 是抽样器多抽的、本批没用上的素材组合，补写时给要换的卡用。都只给程序和补写提示词，不进正文。
   */
  planning?: { history: string[]; hostFirst?: boolean; spareSeeds?: string[]; seedVersion?: string; shortage?: string; seeds?: string[] };
  /** 视频拆解随消息发过的截图 id：补章节、补镜头卡片要再看图（见 lib/video-report） */
  videoImageIds?: string[];
}

export interface ProcessingState {
  fullResponse: string;
  capturedConversationId: string;
  capturedMessageId: string;
  completionTerminal?: CreationCompletion['terminal'];
  usageMetadata: Record<string, unknown>;
  outcome: { kind: 'done' } | { kind: 'error'; message: string };
  nextStep: number;
}

type Trace = <T>(stage: string, run: () => Promise<T>) => Promise<T>;

export async function processGeneration(
  input: ProcessingInput, state: ProcessingState, traced: Trace, send: (data: Record<string, unknown>) => void,
  checkpoint?: (step: string, state: ProcessingState, entering: boolean) => Promise<void>,
): Promise<ProcessingState> {
  const { body, userId, profileId, query, searchQuery, creationSettings, expectedCount,
    boundedIntent, boundedTask, sourceForReview, factMaterial, personaFacts, topicTask, topicPlan,
    topicContext, priorTopics, previousTopic, requestedTopics, directionSeed, generationConversationId,
    creativeWindow, rawResponse } = input;
  let { fullResponse, capturedConversationId, capturedMessageId, completionTerminal, usageMetadata, outcome } = state;
  const tidy = (t: string) => (body.taskType === '审稿优化' ? stripInternalLeaks(t, body.taskType) : sanitizeOutput(t, body.taskType));
  const userSaid = [creationSettings.userIntent, creationSettings.notes, body.inputs?.personalRequirement, body.inputs?.originContent, body.historyInput?.originContent, sourceForReview, JSON.stringify(creationSettings)]
    .filter((x) => typeof x === 'string' && x.trim()).join('\n');
  const factKnown = topicContext ? `${topicContext.constraints}\n${userSaid}`
    : factMaterial ? `${factMaterial}\n${userSaid}` : sourceForReview ? `${query}\n${sourceForReview}` : query;
  // 采访类的问题只在用户确实还没采访时才算（同上面的 boundedIntent：通用规则里的「尚未采访」不能当成用户状态）
  // 脚本：IP 照着念的完整文案，示范情节不算编（lib/script-full-copy）
  const spokenScript = SPOKEN_COPY_TASKS.has(body.taskType);
  const factIssues = (t: string) => [...unsupportedFacts(t, factKnown, { spoken: spokenScript }), ...seasonMisstatements(t, Date.now(), factKnown)]
    .filter((i) => pendingInterview(boundedIntent) || !/^采访(?:经历|结果)/.test(i));
  const snapshot = (nextStep: number): ProcessingState => ({
    fullResponse, capturedConversationId, capturedMessageId, completionTerminal, usageMetadata, outcome, nextStep,
  });
  // 阶段下标属于持久化检查点。保留位置，只跳过当前板块用不到的阶段及其数据库往返。
  const steps: Array<[string, () => Promise<void>, boolean?]> = [
    ['editorial_review', async () => {
      if (outcome.kind === 'done' && topicPlan?.angles.length && !topicTask) {
        fullResponse = anchorDirectionDraft(fullResponse, topicPlan.angles);
      }
      if (outcome.kind === 'done' && sourceForReview && fullResponse.trim()) {
        const requirements = typeof body.personalRequirements === 'string' ? body.personalRequirements : '';
        // 本轮材料（档案、相关方案参考）是事实依据；原稿不是（2026-10-19）
        const material = typeof body.reviewMaterial === 'string' ? body.reviewMaterial : '';
        const verified = await traced('review_verify', () => askDify(reviewVerificationPrompt(sourceForReview, requirements, fullResponse, material), userId, '审稿 原稿事实校对', { signal: AbortSignal.timeout(180_000) })
          .catch(() => ({ ok: false as const, message: '审稿校对未完成' })));
        if (!verified.ok) {
          outcome = { kind: 'error', message: '审稿校对未完成，请重试' };
        } else {
          fullResponse = reconcileReviewSpeechStats(verified.text);
          usageMetadata = combinedReviewUsage(usageMetadata, verified.completion.usage ?? {});
          capturedConversationId = verified.completion.conversationId || capturedConversationId;
          capturedMessageId = verified.completion.messageId || capturedMessageId;
          completionTerminal = verified.completion.terminal;
        }
      }

      if (outcome.kind === 'done' && boundedTask && fullResponse.trim()) {
        const issues = boundedResultIssues(fullResponse, body.taskType, expectedCount, boundedIntent);
        if (issues.length) {
          const corrected = await traced('result_check', () => askDify(boundedRepairPrompt(query, fullResponse, issues, boundedIntent), userId, searchQuery, {signal:AbortSignal.timeout(180_000)})
            .catch(() => ({ok:false as const,message:'交付校对未完成'})));
          if (!corrected.ok || boundedResultIssues(corrected.text, body.taskType, expectedCount, boundedIntent).length) {
            outcome = {kind:'error',message:'结果未满足本轮数量或事实状态要求，请重试'};
          } else {
            usageMetadata = combinedReviewUsage(usageMetadata, corrected.completion.usage ?? {}, 'result_check_steps');
            fullResponse = corrected.text;
            capturedConversationId = corrected.completion.conversationId || capturedConversationId;
            capturedMessageId = corrected.completion.messageId || capturedMessageId;
            completionTerminal = corrected.completion.terminal;
          }
        }
      }
      /*
       * 生成后整理（lib/output-guard）：
       * 1. 去掉内部提示词痕迹（「校对编辑」「本轮校对指令」「节奏自检」）和模型写的自检清单；换掉平台敏感词与绝对化用语。
       *    审稿优化只去提示词痕迹：它的原稿要被引用、比对，不能改动原稿用语。
       * 2. 查出没有出处的价格、顾客见证、经营做法、客户故事、作息，以及时令错配，按 lib/fact-fix 的同一套提示词修正一次。
       *    页面上「这几处请核对」只提醒、不改；这里直接改掉编出来的说法。和「按资料修正」共用每人每天 20 次的额度。
       *    审稿优化的已知素材 = 查询 + 原稿：原稿里写过的说法不算编的。
       */
      if (outcome.kind === 'done' && fullResponse.trim() && !topicTask) {
        const tidied = tidy(fullResponse);
        if (tidied.trim()) fullResponse = tidied;
      }
    }],
    ['script_repair', async () => {
      // 最多修两轮（2026-11-22 产品方：字数实打实）：第一轮补完还差，就拿补过的稿子再补一次；每轮都要比上一轮好才采用
      for (let round = 1; round <= SCRIPT_REPAIR_MAX_ROUNDS; round++) {
      const repairReason = body.taskType === '脚本生成' && outcome.kind === 'done' && fullResponse.trim() ? scriptRepairReason(fullResponse, creationSettings.duration) : null;
      if (!repairReason || scriptRepairLimited(userId)) break;
      {
        console.log('[script-repair] 第', round, '轮 触发:', repairReason, '口播字数:', spokenStep(fullResponse), '时长:', creationSettings.duration || '（未设）');
        const repaired = await traced('script_repair', () => askDify(buildScriptRepairPrompt({ text: fullResponse, reason: repairReason, spoken: spokenStep(fullResponse), duration: creationSettings.duration }), userId, searchQuery, { signal: AbortSignal.timeout(180_000) })
          .catch(() => ({ ok: false as const, message: '脚本修复未完成' })));
        const text = repaired.ok ? tidy(cleanRewriteOutput(repaired.text)) : '';
        const accepted = !!text && acceptScriptRepair(text, creationSettings.duration, spokenStep(fullResponse), spokenPlaceholders(fullResponse));
        console.log('[script-repair] 结果:', repaired.ok ? '返回' : `失败（${repaired.message}）`, '口播字数:', text ? spokenStep(text) : null, '采用:', accepted);
        if (accepted && repaired.ok) {
          usageMetadata = combinedReviewUsage(usageMetadata, repaired.completion.usage ?? {}, 'script_repair_steps');
          fullResponse = text;
        } else break;
      }
      }
      // 修复后口播仍超上限：本地按句裁到预算以内（只删句子，不改字，不新增事实）
      const budgetNow = explicitBudget(creationSettings.duration);
      const spokenNow = body.taskType === '脚本生成' && fullResponse.trim() ? spokenStep(fullResponse) : null;
      if (budgetNow && spokenNow !== null && spokenNow > budgetNow * 1.1) {
        fullResponse = trimSpokenStep(fullResponse, budgetNow);
        console.log('[script-trim] 口播', spokenNow, '字，裁到', budgetNow, '字以内，现为', spokenStep(fullResponse));
      }
    }, body.taskType === '脚本生成'],
    ['script_polish', async () => {
      if (outcome.kind === 'done' && body.taskType === '脚本生成' && SCRIPT_POLISH_ENABLED && fullResponse.trim() && !scriptPolishLimited(userId)) {
        const polish = await polishScript({
          draft: fullResponse,
          query,
          known: factKnown,
          ask: async (prompt) => {
            const r = await traced('script_polish', () => askDify(prompt, userId, '', { signal: AbortSignal.timeout(180_000) })).catch(() => null);
            if (!r || !r.ok) return null;
            usageMetadata = combinedReviewUsage(usageMetadata, r.completion.usage ?? {}, 'script_polish_steps');
            return r.text;
          },
          onStatus: (message) => send({ event: 'status', message }),
          retryDelayMs: 8000,
        });
        console.log('[script-polish]', '调用', polish.calls, '次；', polish.reviewFailed ? '体检没出结果；' : `体检问题 ${polish.firstIssues.length} 条；`, polish.rounds.map((r) => `第${r.round}轮 ${r.applied}/${r.replacements} 处 ${r.scoreBefore}→${r.scoreAfter ?? '-'} ${r.accepted ? '采用' : '未采用'}（${r.reason}）`).join('；'));
        if (polish.changed) fullResponse = tidy(polish.text);
      }
    }, body.taskType === '脚本生成' && SCRIPT_POLISH_ENABLED],
    ['fact_check', async () => {
      if (outcome.kind === 'done' && !topicTask && FACT_AUTO_FIX_TASKS.has(body.taskType) && fullResponse.trim()) {
        const found = factIssues(fullResponse);
        // 限额只计一次：长文分段修正（lib/fact-fix-chunks），短稿整篇修正（原来的做法）
        const may = found.length > 0 && !autoFactFixLimited(userId);
        if (may && fullResponse.length > CHUNK_TRIGGER_CHARS) {
          let chunkUsage: Record<string, unknown> = {};
          const r = await fixInChunks(fullResponse, factIssues, async (prompt) => {
            const f = await traced('fact_fix_chunk', () => askDify(prompt, userId, searchQuery, { signal: AbortSignal.timeout(180_000) }).catch(() => null));
            if (!f || !f.ok) return null;
            chunkUsage = mergeUsage(chunkUsage, f.completion.usage ?? {});
            return tidy(cleanRewriteOutput(f.text));
          }, query, spokenScript);
          console.log('[fact-fix 分段]', body.taskType, '需修段', r.tried, '采用', r.accepted);
          if (r.accepted) {
            usageMetadata = combinedReviewUsage(usageMetadata, chunkUsage, 'fact_fix_steps');
            fullResponse = tidy(r.text);
          }
        } else if (may) {
          const fixed = await traced('fact_fix', () => askDify(buildFactFixPrompt({ text: fullResponse, issues: found, context: query, spoken: spokenScript }), userId, searchQuery, { signal: AbortSignal.timeout(180_000) })
            .catch(() => ({ ok: false as const, message: '按资料修正未完成' })));
          const text = fixed.ok ? tidy(cleanRewriteOutput(fixed.text)) : '';
          console.log('[fact-fix]', body.taskType, '问题', found.length, '返回', fixed.ok, '修正后问题', text ? factIssues(text).length : '-', '过度改写', text ? fixTooBig(fullResponse, text, found) : '-');
          // 只采用真的少了问题、又没有借机重写全文的版本
          if (fixed.ok && text && !fixTooBig(fullResponse, text, found) && factIssues(text).length < found.length) {
            usageMetadata = combinedReviewUsage(usageMetadata, fixed.completion.usage ?? {}, 'fact_fix_steps');
            fullResponse = text;
          }
        }
      }
    }, !topicTask && FACT_AUTO_FIX_TASKS.has(body.taskType)],
    ['detail_check', async () => {
      if (outcome.kind === 'done' && !topicTask && DETAIL_CHECK_TASKS.has(body.taskType) && fullResponse.trim()) {
        const detail = await traced('detail_check', () => askDify(buildDetailCheckPrompt(fullResponse, factKnown), userId, searchQuery, { signal: AbortSignal.timeout(180_000) }).catch(() => null));
        if (detail && detail.ok) usageMetadata = combinedReviewUsage(usageMetadata, detail.completion?.usage ?? {}, 'detail_check_steps');
        const found = detail && detail.ok ? parseDetailCheck(detail.text) : [];
        const may = found.length > 0 && !autoFactFixLimited(userId);
        if (may) {
          const fixed = await traced('detail_fix', () => askDify(buildFactFixPrompt({ text: fullResponse, issues: found, context: query }), userId, searchQuery, { signal: AbortSignal.timeout(180_000) })
            .catch(() => ({ ok: false as const, message: '按资料修正未完成' })));
          const text = fixed.ok ? tidy(cleanRewriteOutput(fixed.text)) : '';
          const accepted = !!text && !fixTooBig(fullResponse, text, found);
          console.log('[detail-check]', body.taskType, '找到', found.length, '采用', accepted);
          if (accepted && fixed.ok) {
            usageMetadata = combinedReviewUsage(usageMetadata, fixed.completion.usage ?? {}, 'detail_fix_steps');
            fullResponse = text;
          }
        }
      }
    }, !topicTask && DETAIL_CHECK_TASKS.has(body.taskType)],
    ['speaker_check', async () => {
      if (outcome.kind === 'done' && !topicTask && SPEAKER_CHECK_TASKS.has(body.taskType) && needsSpeakerCheck(fullResponse)) {
        const speaker = await traced('speaker_check', () => askDify(buildSpeakerCheckPrompt(fullResponse, factKnown), userId, searchQuery, { signal: AbortSignal.timeout(180_000) }).catch(() => null));
        if (speaker && speaker.ok) usageMetadata = combinedReviewUsage(usageMetadata, speaker.completion?.usage ?? {}, 'speaker_check_steps');
        const found = speaker && speaker.ok ? parseSpeakerCheck(speaker.text) : [];
        const may = found.length > 0 && !autoFactFixLimited(userId);
        if (may) {
          const fixed = await traced('speaker_fix', () => askDify(buildSpeakerFixPrompt({ text: fullResponse, issues: found }), userId, searchQuery, { signal: AbortSignal.timeout(180_000) })
            .catch(() => ({ ok: false as const, message: '说话人修正未完成' })));
          const text = fixed.ok ? tidy(cleanRewriteOutput(fixed.text)) : '';
          const accepted = !!text && !fixTooBig(fullResponse, text, found);
          console.log('[speaker-check]', body.taskType, '找到', found.length, '采用', accepted);
          if (accepted && fixed.ok) {
            usageMetadata = combinedReviewUsage(usageMetadata, fixed.completion.usage ?? {}, 'speaker_fix_steps');
            fullResponse = text;
          }
        }
      }
      // 仍然没有出处的句子直接换成【待确认】占位（确定性，不再让模型改写；标准 E3 允许这种写法）
      if (outcome.kind === 'done' && !topicTask && FACT_AUTO_FIX_TASKS.has(body.taskType) && fullResponse.trim()) {
        const held = holdUnsupported(fullResponse, factIssues);
        if (held.held) {
          console.log('[evidence] 占位', body.taskType, '句数', held.held);
          fullResponse = held.text;
        }
      }
    }, !topicTask && (SPEAKER_CHECK_TASKS.has(body.taskType) || FACT_AUTO_FIX_TASKS.has(body.taskType))],
    ['years_repair', async () => {
      if (outcome.kind === 'done' && !topicTask && needsSentenceRepair(body.taskType) && fullResponse.trim()) {
        const years = await repairYears(fullResponse, async (prompt) => {
          const f = await traced('years_repair', () => askDify(prompt, userId, searchQuery, { signal: AbortSignal.timeout(180_000) }).catch(() => null));
          if (!f || !f.ok) return null;
          usageMetadata = combinedReviewUsage(usageMetadata, f.completion?.usage ?? {}, 'years_repair_steps');
          return f.text;
        }, personaFacts, `${body.taskType}；用户原意：${(creationSettings.userIntent ?? '').slice(0, 200)}`, () => !sentenceRepairLimited(userId));
        console.log('[years-repair]', body.taskType, '尝试', years.tried, '采用', years.accepted);
        if (years.accepted) fullResponse = years.text;
      }
    }],
    ['reality_repair', async () => {
      if (outcome.kind === 'done' && !topicTask && needsSentenceRepair(body.taskType) && fullResponse.trim()) {
        const reality = await repairReality(fullResponse, async (prompt) => {
          const f = await traced('reality_repair', () => askDify(prompt, userId, searchQuery, { signal: AbortSignal.timeout(180_000) }).catch(() => null));
          if (!f || !f.ok) return null;
          usageMetadata = combinedReviewUsage(usageMetadata, f.completion?.usage ?? {}, 'reality_repair_steps');
          return f.text;
        }, `${body.taskType}；用户原意：${(creationSettings.userIntent ?? '').slice(0, 200)}`, () => !sentenceRepairLimited(userId));
        console.log('[reality-repair]', body.taskType, '尝试', reality.tried, '采用', reality.accepted);
        if (reality.accepted) fullResponse = reality.text;
      }
      // 拆解的变现方向是 JSON：按行的整理改坏了就换回模型原文里的结构块（2026-10-15）
    }],
    ['structure_check', async () => {
      /*
       * 视频拆解（2026-11-22 补接）：第一轮提示词只写到第十二章，并告诉模型「第十三章五个新作品另行生成」，
       * 但 caabb28 上线时这一步没接上，用户拆完拿不到 5 条按档案能拍的作品（长视频的逐镜卡片也缺）。
       * completeVideoReport 补缺章、分批补镜头卡片、再按档案生成并核对五个方向；写不齐就明说「拆片未完成」，不交半成品。
       */
      if (outcome.kind === 'done' && body.taskType === '拆解爆款' && input.videoImageIds?.length && fullResponse.trim()) {
        const images = input.videoImageIds;
        try {
          fullResponse = await completeVideoReport(fullResponse, query, async (q, withImages, stage) => {
            send({ event: 'status', message: `正在${stage}` });
            const r = await traced('video_report', () => askDify(q, userId, '', { signal: AbortSignal.timeout(900_000), ...(withImages ? { imageFileIds: images } : {}) }));
            if (!r.ok) throw new Error(`拆片未完成：${r.message}`);
            usageMetadata = combinedReviewUsage(usageMetadata, r.completion.usage ?? {}, 'video_report_steps');
            return r.text;
          }, (report) => send({ event: 'message_replace', answer: report }));
        } catch (e) {
          const message = e instanceof Error && e.message.startsWith('拆片未完成') ? e.message : '拆片未完成：后续章节和五个方向没有写完，请重试';
          console.warn('[video-report]', message);
          outcome = { kind: 'error', message };
          return;
        }
      }
      if (outcome.kind === 'done' && body.taskType === '拆解爆款' && fullResponse.trim()) {
        fullResponse = keepStructureBlock(rawResponse, fullResponse);
      }
      /*
       * 文字拆解（2026-11-22）：方向和分析一起写，不到 5 条、JSON 坏了、还有占位符，或有档案却没写档案依据，就补写一次——
       * 只重写方向那个代码块，正文一字不动；问题只进补写提示词，不进正文。补写稿问题更少、条数不降才采用，否则原稿照旧，页面照常提示。
       */
      if (outcome.kind === 'done' && body.taskType === '拆解爆款' && !input.videoImageIds?.length && fullResponse.trim()) {
        const profileMode = query.includes('- 档案名称：');
        const issues = breakdownDirectionIssues(fullResponse, profileMode);
        if (issues.length) {
          send({ event: 'status', message: '正在补齐 5 条可拍的方向' });
          const before = splitBreakdownResult(fullResponse).templates.length;
          const repaired = await traced('direction_repair', () => askDify(buildDirectionRepairPrompt({ query, draft: fullResponse, issues }), userId, '', { signal: AbortSignal.timeout(240_000) })
            .catch(() => ({ ok: false as const, message: '补写方向未完成' })));
          const merged = repaired.ok ? applyDirectionRepair(fullResponse, repaired.text) : null;
          const after = merged ? breakdownDirectionIssues(merged, profileMode) : null;
          const accepted = !!merged && !!after && after.length < issues.length && splitBreakdownResult(merged).templates.length >= before;
          console.log('[direction-repair]', '问题', issues.length, '补写', repaired.ok, '补后问题', after ? after.length : '-', '采用', accepted);
          if (repaired.ok) usageMetadata = combinedReviewUsage(usageMetadata, repaired.completion.usage ?? {}, 'direction_repair_steps');
          if (accepted && merged) fullResponse = merged;
        }
      }
      if (outcome.kind === 'done' && hasObviousCutoff(fullResponse)) {
        outcome = { kind: 'error', message: '回答在结构标签处中断，请重试' };
      }
      if (outcome.kind === 'done' && body.taskType === '标题封面') {
        const reconciled = reconcileTitleCounts(fullResponse);
        if (reconciled !== fullResponse) {
          fullResponse = reconciled;
        }
      }
    }],
    ['topic_review', async () => {
      if (outcome.kind !== 'done' || !topicTask) return;
      // 选题是用户拿走的交付物：不得在生成后改写、筛掉或用内部规则减少条数。
      // 质量信息只做旁路统计，供页面展示，不影响正文和本轮交付数量。
      const topics = splitTopicSections(fullResponse);
      const quality = topicQualitySummary(fullResponse, { allowParallel: Boolean(topicContext?.allowParallelComparison) });
      usageMetadata = {
        ...usageMetadata,
        topic_quality: {
          accepted: quality.accepted,
          needs_confirmation: quality.needsConfirmation,
          blocked: quality.blocked,
          // 2026-11-21：高创意要叠加 2 个元素；只统计每条写了几个，供复盘看达成率，不改正文
          difficulty: typeof body.inputs?.difficulty === 'string' ? body.inputs.difficulty : undefined,
          elements_stacked: topics.filter(t => stackedElementCount(t.body) >= 2).length,
          elements_single: topics.filter(t => stackedElementCount(t.body) === 1).length,
        },
      };
      send({
        event: 'topic_batch',
        requested: requestedTopics ?? topics.length,
        count: topics.length,
        checked: true,
        removed: 0,
        replaced: 0,
        accepted: quality.accepted,
        needsConfirmation: quality.needsConfirmation,
        blocked: quality.blocked,
      });
      if (quality.needsConfirmation) {
        send({ event: 'status', message: `${quality.needsConfirmation} 条选题需要现场补充证据或核实事实，正文保持原样` });
      }
    }, topicTask],
    ['plan_route_check', async () => {
      // 本批种子只记进用量元数据（复盘达成率用），不进正文
      if (input.planning?.seedVersion) usageMetadata = { ...usageMetadata, planning_seed: { version: input.planning.seedVersion, seeds: input.planning.seeds ?? [], shortage: input.planning.shortage ?? '' } };
      const settings = body.historyInput ?? body.inputs ?? {};
      const total = Number(settings.count);
      if (!Number.isSafeInteger(total) || total <= 0) return;
      const monthly = body.taskType === '内容规划';
      // 新内容规划、创作方向只用四大脚本：按全四大脚本核对，并加验母题字段与伪差异。
      const fourOnly = isPlanningFourOnlyPolicy(settings.routePolicy) || isPlanningFourOnlyPolicy(creationSettings.routePolicy);
      const share = fourOnly ? 100 : normalizeScriptShare(settings.scriptsShare ?? DEFAULT_SCRIPT_SHARE);
      const picked = !fourOnly && settings.routeManual && Array.isArray(settings.pickedRoutes)
        ? settings.pickedRoutes.filter((key: unknown): key is string => typeof key === 'string') : [];
      const mix = settings.contentMix as ContentMix | undefined;
      const cardIssues = (text: string) => fourOnly ? planningCardIssues(text) : [];
      const check = (text: string) => {
        // 主角集中度只用于定点补写，不算不合格
        const cards = cardIssues(text).filter(c => !c.soft);
        if (cards.length) return cards.map(c => '方向' + (c.index + 1) + c.reason).join('；');
        const issue = planRouteIssue(text, total, share, monthly, picked, factKnown);
        if (issue || !monthly || !mix || !CONTENT_ROLE_LIST.every(role => Number.isFinite(mix[role]))) return issue;
        const purpose = checkPlan(text, { mix, source: 'override', label: '本轮设置' }, total);
        return purpose.ok ? '' : '按视频目的核对，本月需要' + purpose.expected + '，实际为' + purpose.summary;
      };
      const fillHooks = async (text: string) => {
        const hooks = planHookRepair(text);
        if (!hooks) return text;
        const fill = await traced('plan_hook_repair', () => askDify(hooks.prompt, userId, '', {
          conversationId: generationConversationId || undefined, signal: AbortSignal.timeout(120_000),
        })).catch(() => null);
        if (!fill?.ok) return text;
        usageMetadata = combinedReviewUsage(usageMetadata, fill.completion.usage ?? {}, 'plan_route_repair');
        return tidy(holdUnsupported(hooks.apply(fill.text), factIssues).text);
      };
      if (fourOnly) {
        /*
         * 四大脚本新链（2026-11-22 同质化整改）：只定点重写有问题的卡，合格卡一字不动，不再整份重写。
         * 硬问题（36 计、缺母题字段、结构认不出、元素栏不对、排期对不上）修不好就报错并保留草稿，和原来一样；
         * 软问题（主角或元素太集中、和同批或近期历史几乎一样）修不好照原样交付，只在页面状态里提示。
         */
        fullResponse = canonicalFourScriptLabels(fullResponse);
        const rows = monthly ? scheduleRowsOf(query) : [];
        const history = input.planning?.history ?? [];
        const issuesOf = (text: string) => {
          const all = [...planningCardIssues(text, { history, hostFirst: input.planning?.hostFirst }), ...planCardRouteIssues(text, monthly, factKnown), ...scheduleIssues(text, rows)];
          const byIndex = new Map<number, PlanningCardIssue>();
          // 同一张卡有硬有软时按硬的算；原因合并给补写
          for (const issue of all) {
            const prev = byIndex.get(issue.index);
            byIndex.set(issue.index, prev ? { index: issue.index, reason: prev.reason + '；' + issue.reason, soft: Boolean(prev.soft && issue.soft) } : issue);
          }
          return [...byIndex.values()].sort((a, b) => a.index - b.index);
        };
        // 整批层面的硬问题（卡片数量、配比），补写一张张卡修不了
        const batchIssue = (text: string) => {
          const cards = planningCardsOf(text);
          if (!cards.length) return '没有可识别的方向卡';
          if (!monthly) return '';
          const missing = rows.filter(r => !cards.some(c => Number(c.match(/^#{2,4}\s*方向\s*(\d+)/)?.[1]) === r.slot));
          if (missing.length) return '排期表的' + missing.map(r => '方向' + r.slot).join('、') + '没有写成方向卡';
          if (!mix || !CONTENT_ROLE_LIST.every(role => Number.isFinite(mix[role]))) return '';
          const purpose = checkPlan(text, { mix, source: 'override', label: '本轮设置' }, total);
          return purpose.ok ? '' : '按视频目的核对，本月需要' + purpose.expected + '，实际为' + purpose.summary;
        };
        const hardCount = (text: string) => issuesOf(text).filter(i => !i.soft).length + (batchIssue(text) ? 100 : 0);
        const softCount = (text: string) => issuesOf(text).filter(i => i.soft).length;
        const before = issuesOf(fullResponse);
        if (!before.length && !batchIssue(fullResponse)) return;
        send({ event: 'status', message: before.every(i => i.soft) && !batchIssue(fullResponse) ? '有几个方向和别的方向或以前出过的较像，正在只换这几张' : '有几张方向卡没写全，正在只补这几张' });
        let current = fullResponse;
        // 内容规划漏了排期行：只补漏掉的那几行
        const missingRows = monthly ? rows.filter(r => !planningCardsOf(current).some(c => Number(c.match(/^#{2,4}\s*方向\s*(\d+)/)?.[1]) === r.slot)) : [];
        if (missingRows.length) {
          const add = planMissingRowsRepair(current, missingRows, query);
          const fill = await traced('plan_rows_repair', () => askDify(add.prompt, userId, '', {
            conversationId: generationConversationId || undefined, signal: AbortSignal.timeout(180_000),
          })).catch(() => null);
          if (fill?.ok) {
            usageMetadata = combinedReviewUsage(usageMetadata, fill.completion.usage ?? {}, 'plan_route_repair');
            current = canonicalFourScriptLabels(tidy(holdUnsupported(add.apply(fill.text), factIssues).text));
          }
        }
        const spare = [...(input.planning?.spareSeeds ?? [])];
        for (let round = 0; round < 2; round++) {
          const issues = issuesOf(current);
          if (!issues.length) break;
          const seeds = new Map<number, string>();
          for (const issue of issues) if (issue.soft && spare.length) seeds.set(issue.index, spare.shift()!);
          const repair = planningCardRepair(current, issues, seeds);
          if (!repair) break;
          const fill = await traced('plan_card_repair', () => askDify(repair.prompt, userId, '', {
            conversationId: generationConversationId || undefined, signal: AbortSignal.timeout(180_000),
          })).catch(() => null);
          if (!fill?.ok) break;
          usageMetadata = combinedReviewUsage(usageMetadata, fill.completion.usage ?? {}, 'plan_route_repair');
          const next = canonicalFourScriptLabels(tidy(holdUnsupported(repair.apply(fill.text), factIssues).text));
          // 补写稿更好才采用：硬问题变少，或硬问题不变、软问题变少
          const [h0, s0, h1, s1] = [hardCount(current), softCount(current), hardCount(next), softCount(next)];
          if (!(h1 < h0 || (h1 === h0 && s1 < s0))) break;
          current = next;
        }
        if (issuesOf(current).some(i => i.reason.includes('爆款元素一栏'))) {
          const patched = await fillHooks(current);
          if (hardCount(patched) <= hardCount(current)) current = patched;
        }
        if (hardCount(current) === 0) {
          fullResponse = current;
          const left = softCount(current);
          usageMetadata = { ...usageMetadata, planning_check: { before: before.length, soft_left: left } };
          if (left) send({ event: 'status', message: `还有 ${left} 个方向和别的方向或以前出过的较像，正文保持原样，可以单独勾选重写` });
          return;
        }
        if (hardCount(fullResponse) === 0) {
          // 原稿只有软问题、补写反而引入了硬问题：交付原稿
          usageMetadata = { ...usageMetadata, planning_check: { before: before.length, soft_left: softCount(fullResponse) } };
          send({ event: 'status', message: '有几个方向和别的方向或以前出过的较像，正文保持原样，可以单独勾选重写' });
          return;
        }
        console.warn('[plan-route]', body.taskType, '定点修正后仍不合格', batchIssue(current) || issuesOf(current).filter(i => !i.soft).map(i => '方向' + (i.index + 1) + i.reason).join('；').slice(0, 200));
        outcome = { kind: 'error', message: '方向卡没有全部达到四大脚本和人货场要求，已保留草稿，请重试' };
        return;
      }
      // 以下是没有四大脚本策略的旧记录：原来的核对与修正流程不变

      const issue = check(fullResponse);
      const spreadOnly = !issue && cardIssues(fullResponse).length > 0;
      if (!issue && !spreadOnly) return;
      send({ event: 'status', message: spreadOnly ? '有几个方向主角太集中，正在换人重写这几张' : '正在按所选脚本打法核对条数并调整内容' });
      // 只重写不合格的方向卡，合格卡一字不动（最多两轮）。
      const repairCards = async (text: string) => {
        let current = text;
        for (let round = 0; round < 2; round++) {
          const repair = planningCardRepair(current, cardIssues(current));
          if (!repair) break;
          const fill = await traced('plan_card_repair', () => askDify(repair.prompt, userId, '', {
            conversationId: generationConversationId || undefined, signal: AbortSignal.timeout(180_000),
          })).catch(() => null);
          if (!fill?.ok) break;
          usageMetadata = combinedReviewUsage(usageMetadata, fill.completion.usage ?? {}, 'plan_route_repair');
          current = canonicalFourScriptLabels(tidy(holdUnsupported(repair.apply(fill.text), factIssues).text));
        }
        return current;
      };
      if (spreadOnly) {
        // 只换主角太集中的那几张；补写后整体还合格才采用，否则原样交付
        const spread = await repairCards(fullResponse);
        if (!check(spread)) fullResponse = spread;
        return;
      }
      let working = fullResponse;
      if (cardIssues(working).length) {
        working = await repairCards(working);
        if (!check(working)) { fullResponse = working; return; }
      }
      if (check(working).includes('缺少爆款元素')) {
        const patched = await fillHooks(working);
        if (!check(patched)) { fullResponse = patched; return; }
      }
      const monthlyRepair = monthly && total <= 100 && mix && CONTENT_ROLE_LIST.every(r => Number.isFinite(mix[r]) && mix[r] >= 0) &&
        CONTENT_ROLE_LIST.reduce((sum, r) => sum + mix[r], 0) === 100 ? monthlyRepairPlan(total, mix, share, picked, query, fourOnly) : null;
      const prompt = monthlyRepair?.prompt ?? [query, '校正刚才的完整方案。' + (check(working) || issue),
        '同步改写受影响方向的内容、爆款元素、拍摄建议及汇总。保留用户的目的配比、事实与拍摄限制。输出整份可直接使用的完整修正版。',
        working].join('\n\n');
      const fixed = await traced('plan_route_repair', () => askDify(prompt, userId, '', {
        conversationId: generationConversationId || undefined, signal: AbortSignal.timeout(300_000),
      })).catch(() => null);
      if (fixed?.ok) {
        usageMetadata = combinedReviewUsage(usageMetadata, fixed.completion.usage ?? {}, 'plan_route_repair');
        let candidate = monthlyRepair?.render(fixed.text) ?? fixed.text;
        if (monthlyRepair && candidate === fixed.text && check(candidate)) {
          const missing = await traced('plan_route_missing', () => askDify(monthlyRepair.remainingPrompt(), userId, '', {
            conversationId: generationConversationId || undefined, signal: AbortSignal.timeout(180_000),
          })).catch(() => null);
          if (missing?.ok) {
            usageMetadata = combinedReviewUsage(usageMetadata, missing.completion.usage ?? {}, 'plan_route_repair');
            candidate = monthlyRepair.render(missing.text) ?? candidate;
          }
        }
        candidate = tidy(holdUnsupported(candidate, factIssues).text);
        if (cardIssues(candidate).length) candidate = await repairCards(candidate);
        if (check(candidate).includes('缺少爆款元素')) candidate = await fillHooks(candidate);
        const remaining = check(candidate);
        if (!remaining) { fullResponse = candidate; return; }
        console.warn('[plan-route]', body.taskType, '修正后', remaining.split('。')[0]);
      } else {
        console.warn('[plan-route]', body.taskType, '修正返回', fixed?.message ?? '调用失败');
      }
      outcome = { kind: 'error', message: fourOnly ? '方向卡没有全部达到四大脚本和人货场要求，已保留草稿，请重试' : '脚本打法配比未达标，已保留草稿，请重试' };
    }, body.taskType === '内容规划' || body.taskType === '创作方向'],
  ];
  for (let i = state.nextStep; i < steps.length && outcome.kind === 'done'; i++) {
    const [name, run, applicable = true] = steps[i];
    if (!applicable) continue;
    await checkpoint?.(name, snapshot(i), true);
    await run();
    await checkpoint?.(name, snapshot(i + 1), false);
  }
  return snapshot(steps.length);
}
