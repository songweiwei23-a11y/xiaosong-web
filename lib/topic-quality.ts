import { editTopicSections, splitTopicSections, topicKey, type TopicSection } from '@/lib/topic-library';
import { VIRAL_ELEMENTS } from '@/lib/viral-elements';

/**
 * 选题从生成、交接到反馈共用的最小质量事实。
 *
 * 这不是让模型多写一份说明，而是从已经交付给用户的栏目中抽取：任何不能
 * 还原为“问题→证据→动作→看点”的题，都不能被误标为已通过质量核对。
 */
export interface TopicQualityContract {
  /** 规划阶段生成的稳定候选 ID；标题润色或重排不改变它。 */
  candidateId?: string;
  title: string;
  question: string;
  material: string;
  shoot: string;
  payoff: string;
  element: string;
  frame: string;
  factBoundary: string;
  anchor?: string;
  sourceQuote?: string;
  evidenceKey?: string;
  actionKey?: string;
  parallel?: boolean;
  qualityLevel?: TopicQualityLevel;
  qualityIssues?: string[];
}

export type TopicQualityLevel = 'accepted' | 'needs_confirmation' | 'blocked';

export interface TopicQualityAssessment {
  title: string;
  level: TopicQualityLevel;
  issues: string[];
  contract: TopicQualityContract;
}

function compact(value: string, max = 360): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

function sectionValue(body: string, names: RegExp): string {
  const lines = body.replace(/<!--[^]*?-->/g, '').split('\n');
  for (let index = 0; index < lines.length; index++) {
    const raw = lines[index].trim();
    const normalized = raw.replace(/\*\*/g, '').replace(/^(?:[-*]\s*)?(?:[0-9]️?⃣\s*)?(?:🅰\s*)?/, '').trim();
    const colon = normalized.match(/^(.+?)[：:]\s*(.*)$/u);
    if (colon && names.test(colon[1])) return compact(colon[2].trim() || collectContinuation(lines, index + 1).join(' '));
    const heading = normalized.replace(/^#+\s*/, '').trim();
    if (names.test(heading) && (!/[：:]/u.test(heading)) && (raw.startsWith('**') || /^#{1,6}\s/.test(raw))) {
      return compact(collectContinuation(lines, index + 1).join(' '));
    }
  }
  return '';
}

function collectContinuation(lines: string[], start: number): string[] {
  const values: string[] = [];
  for (let index = start; index < lines.length; index++) {
    const raw = lines[index].trim();
    if (!raw) continue;
    if (/^(?:#{1,6}\s|\*\*[^*]+\*\*\s*$|[-*]\s*\*\*[^*]+\*\*\s*[：:])/.test(raw)) break;
    values.push(raw.replace(/\*\*/g, ''));
  }
  return values;
}

function elementOf(body: string): { element: string; payoff: string } {
  const raw = sectionValue(body, /爆款元素/u);
  const found = VIRAL_ELEMENTS.find(({ name }) => raw.includes(name));
  const [, payoff = ''] = raw.split(/[｜|]/u, 2);
  return { element: found?.id ?? '', payoff: compact(payoff) };
}

function explicitParallel(text: string): boolean {
  return /(?:两地|两城|双城|两边).{0,36}(?:分别|各自|轮流|对照|比较|实测)|(?:分别|轮流).{0,24}(?:两地|两城|双城|两边)/u.test(text);
}

export function topicQualityContract(section: TopicSection): TopicQualityContract {
  const body = section.body;
  const element = elementOf(body);
  const question = sectionValue(body, /核心问题|观众价值/u);
  const material = sectionValue(body, /取材|内容推进|可拍证据|关键画面/u);
  const shoot = sectionValue(body, /脚本结构|拍摄动作|镜头动作/u) || sectionValue(body, /关键画面|主要动作/u);
  return {
    title: section.title,
    question,
    material,
    shoot,
    payoff: element.payoff || sectionValue(body, /看点|观众收获|结果落点|镜头兑现/u),
    element: element.element,
    frame: sectionValue(body, /表达框架|打法/u),
    factBoundary: sectionValue(body, /事实边界/u),
    anchor: sectionValue(body, /承接/u) || undefined,
    sourceQuote: sectionValue(body, /来源引用|原文依据/u) || undefined,
    evidenceKey: sectionValue(body, /关键证据/u) || undefined,
    actionKey: sectionValue(body, /主要动作/u) || undefined,
    parallel: explicitParallel(`${section.title}\n${section.body}`)
      || /(?:南乐|濮阳)(?:的)?老板[^。！？\n]{0,70}[，,；;：:]\s*郑州(?:的)?老板|郑州(?:的)?老板[^。！？\n]{0,70}[，,；;：:]\s*(?:南乐|濮阳)(?:的)?老板/u.test(section.title),
    qualityLevel: undefined,
    qualityIssues: undefined,
  };
}

export function assessTopicQuality(section: TopicSection, options: { allowParallel?: boolean } = {}): TopicQualityAssessment {
  const contract = topicQualityContract(section);
  const issues: string[] = [];
  if (!contract.question) issues.push('缺少观众问题');
  if (!contract.material) issues.push('缺少可拍证据或取材计划');
  if (!contract.shoot) issues.push('缺少主要镜头动作');
  if (!contract.element) issues.push('缺少可识别的主爆款元素');
  if (section.title.normalize('NFKC').match(/(?:全网|全城|全国|行业|唯一)(?:最低|最便宜|第一|最好|最差|最多|唯一|没有之一)|(?:最低|最便宜|第一|最好|最多)(?:价|名|记录|案例)/u)) {
    issues.push('标题含无来源支撑的绝对化事实');
  }
  if (contract.parallel && !options.allowParallel) issues.push('未经授权的两地平行结构');

  // 没有结果落点或事实边界时，拍摄仍可能成立，但必须提示现场补充。
  const confirmations: string[] = [];
  if (!contract.payoff) confirmations.push('待补镜头如何兑现看点');
  if (!contract.factBoundary) confirmations.push('待补已知事实与现场待核实边界');
  const blocked = issues.length > 0;
  return {
    title: section.title,
    level: blocked ? 'blocked' : confirmations.length ? 'needs_confirmation' : 'accepted',
    issues: [...issues, ...confirmations],
    contract,
  };
}

export function assessTopicBatch(markdown: string, options: { allowParallel?: boolean; honorMetadata?: boolean } = {}): TopicQualityAssessment[] {
  const seen = new Set<string>();
  return splitTopicSections(markdown).map((section) => {
    const assessment = assessTopicQuality(section, options);
    const contractMetadata = readTopicQualityMetadata(section);
    if (options.honorMetadata !== false && contractMetadata?.qualityLevel && ['accepted', 'needs_confirmation', 'blocked'].includes(contractMetadata.qualityLevel)) {
      assessment.level = contractMetadata.qualityLevel;
      assessment.issues = contractMetadata.qualityIssues ?? assessment.issues;
      assessment.contract = contractMetadata;
    } else if (contractMetadata) {
      // Re-evaluate the visible draft after edits, but retain planning provenance and stable keys.
      assessment.contract = {
        ...assessment.contract,
        candidateId: contractMetadata.candidateId,
        anchor: contractMetadata.anchor,
        sourceQuote: contractMetadata.sourceQuote,
        evidenceKey: contractMetadata.evidenceKey || assessment.contract.evidenceKey,
        actionKey: contractMetadata.actionKey || assessment.contract.actionKey,
        parallel: contractMetadata.parallel ?? assessment.contract.parallel,
      };
    }
    const evidence = topicKey(assessment.contract.evidenceKey || assessment.contract.material);
    const action = topicKey(assessment.contract.actionKey || assessment.contract.shoot);
    if (evidence && action) {
      const fingerprint = `${evidence}:${action}`;
      if (seen.has(fingerprint)) {
        assessment.level = 'blocked';
        assessment.issues.push('与本批已有选题使用相同证据和主要动作');
      }
      seen.add(fingerprint);
    }
    return assessment;
  });
}

export function stripTopicQualityMetadata(markdown: string): string {
  return markdown
    .replace(/<!--\s*kaiwu-topic-quality:[\s\S]*?-->\s*/ig, '')
    .trim();
}

export function attachTopicQualityMetadata(markdown: string, options: { allowParallel?: boolean } = {}): string {
  const sections = splitTopicSections(markdown);
  const assessments = assessTopicBatch(markdown, { ...options, honorMetadata: false });
  const edits = new Map<number, TopicSection>();
  sections.forEach((section, index) => {
    const existing = readTopicQualityMetadata(section);
    const assessment = assessments[index];
    const previous: Partial<TopicQualityContract> = existing ?? {};
    const basis = previous.evidenceKey || assessment.contract.evidenceKey || assessment.contract.material;
    const action = previous.actionKey || assessment.contract.actionKey || assessment.contract.shoot;
    const candidateId = previous.candidateId || `topic-${topicKey(`${basis}|${action}|${assessment.contract.question}|${topicKey(section.title)}`).slice(0, 56)}`;
    const contract: TopicQualityContract = {
      ...assessment.contract,
      ...previous,
      title: section.title,
      question: assessment.contract.question,
      material: assessment.contract.material,
      shoot: assessment.contract.shoot,
      payoff: assessment.contract.payoff,
      element: assessment.contract.element,
      frame: assessment.contract.frame,
      factBoundary: assessment.contract.factBoundary,
      candidateId,
      qualityLevel: assessment.level,
      qualityIssues: assessment.issues,
    };
    if (JSON.stringify(existing) === JSON.stringify(contract)) return;
    const visibleBody = section.body.replace(/<!--\s*kaiwu-topic-quality:[\s\S]*?-->/ig, '').trim();
    edits.set(index, { ...section, body: `${topicQualityMetadata(contract)}\n${visibleBody}`.trim() });
  });
  return edits.size ? editTopicSections(markdown, edits) : markdown;
}

export function topicQualityInstanceMap(markdown: string, instances: Array<{ id: string; candidate_id?: string; title?: string }>): Record<string, string> {
  const byCandidate = new Map(instances.flatMap((instance) => instance.candidate_id ? [[instance.candidate_id, instance.id] as const] : []));
  const byTitle = new Map(instances.flatMap((instance) => instance.title ? [[topicKey(instance.title), instance.id] as const] : []));
  const result: Record<string, string> = {};
  for (const [index, section] of splitTopicSections(markdown).entries()) {
    const candidateId = readTopicQualityMetadata(section)?.candidateId || `topic-${index + 1}-${section.title.slice(0, 48)}`;
    const instanceId = byCandidate.get(candidateId) || byTitle.get(topicKey(section.title));
    if (instanceId) result[section.title] = instanceId;
  }
  return result;
}

export function topicQualityFactBlock(contract: TopicQualityContract | undefined): string {
  if (!contract) return '';
  return [
    '【选题质量事实】',
    contract.question ? `- 观众问题：${contract.question}` : '',
    contract.material ? `- 可拍证据/取材：${contract.material}` : '',
    contract.shoot ? `- 主要镜头动作：${contract.shoot}` : '',
    contract.payoff ? `- 镜头兑现：${contract.payoff}` : '',
    contract.factBoundary ? `- 事实边界：${contract.factBoundary}` : ' - 事实边界：现场未知结果必须以实际观察或原话呈现，不得预设。',
    contract.sourceQuote ? `- 来源引用：${contract.sourceQuote}` : '',
    contract.evidenceKey ? `- 关键证据：${contract.evidenceKey}` : '',
    contract.actionKey ? `- 关键动作：${contract.actionKey}` : '',
  ].filter(Boolean).join('\n');
}

export function topicQualityMetadata(contract: TopicQualityContract): string {
  const safe = JSON.stringify(contract).replace(/--/g, '—');
  return `<!-- kaiwu-topic-quality:${safe} -->`;
}

export function readTopicQualityMetadata(section: TopicSection): TopicQualityContract | null {
  const raw = section.body.match(/<!--\s*kaiwu-topic-quality:([\s\S]*?)-->/i)?.[1];
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<TopicQualityContract>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.question !== 'string' || typeof parsed.material !== 'string' || typeof parsed.shoot !== 'string') return null;
    return { ...topicQualityContract(section), ...parsed, title: section.title };
  } catch {
    return null;
  }
}

/** 供事件、存档和下游交接使用；不把内部 JSON 插进用户可见正文。 */
export function topicQualitySummary(markdown: string, options: { allowParallel?: boolean } = {}) {
  const assessments = assessTopicBatch(markdown, options);
  return {
    total: assessments.length,
    accepted: assessments.filter(({ level }) => level === 'accepted').length,
    needsConfirmation: assessments.filter(({ level }) => level === 'needs_confirmation').length,
    blocked: assessments.filter(({ level }) => level === 'blocked').length,
    assessments,
  };
}
