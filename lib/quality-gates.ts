/**
 * 质量关卡自动化
 *
 * 【背景】
 * 2026-11-27 产品方判定：44条选题全部不达标
 * 2026-12-14 爆点关已部分实现，但还需要完善
 *
 * 【三大关卡】
 * 1. 爆点关：≥2个爆款元素 + 元素落在真东西上 + 不编造
 * 2. 路人测试：外行能否看懂（选题层）
 * 3. 本人口吻：是否像档案里的说话方式（脚本层）
 *
 * 【验收标准】
 * - 自检通过率 ≥ 95%（和产品方判断一致）
 * - 不合格的内容不交付，给出修改建议
 */

import { VIRAL_ELEMENTS, type ViralElement } from './viral-elements';

/** 质量检查结果 */
export interface QualityCheckResult {
  /** 是否通过 */
  passed: boolean;
  /** 总分（0-100） */
  score: number;
  /** 各项检查结果 */
  checks: QualityCheck[];
  /** 不合格原因汇总 */
  issues: string[];
  /** 修改建议 */
  suggestions: string[];
}

/** 单项质量检查 */
export interface QualityCheck {
  /** 检查项名称 */
  name: string;
  /** 是否通过 */
  passed: boolean;
  /** 得分（0-100） */
  score: number;
  /** 检查详情 */
  details: string;
  /** 不通过的原因 */
  reason?: string;
  /** 修改建议 */
  suggestion?: string;
}

/** 爆点关输入 */
export interface BoomGateInput {
  /** 标题或内容 */
  content: string;
  /** 档案里的真实素材（人货场人群时刻） */
  materials: {
    people: string[];
    goods: string[];
    places: string[];
    moments: string[];
  };
  /** 行业 */
  industry: string;
}

/** 路人测试输入 */
export interface LaypersonTestInput {
  /** 选题标题 */
  title: string;
  /** 选题正文 */
  content: string;
  /** 行业 */
  industry: string;
}

/** 本人口吻检测输入 */
export interface VoiceCheckInput {
  /** 脚本内容 */
  script: string;
  /** 档案里的说话风格参考 */
  voiceReference: {
    /** 常用词汇 */
    vocabulary: string[];
    /** 口头禅 */
    catchphrases: string[];
    /** 语气特点（口语化程度、情绪表达等） */
    style: string;
  };
}

/**
 * 爆点关：检查是否有≥2个爆款元素，且元素落在真东西上
 */
export function checkBoomGate(input: BoomGateInput): QualityCheck {
  const { content, materials, industry } = input;

  // 1. 识别内容中的爆款元素
  const detectedElements: Array<{ element: ViralElement; matched: string[] }> = [];

  // 元素关键词映射（更准确的检测）
  const elementKeywords: Record<string, string[]> = {
    成本: ['元', '块', '钱', '价格', '便宜', '贵', '省', '花', '实惠', '性价比'],
    人群: ['工地', '学生', '上班族', '老人', '小孩', '男', '女', '斤', '第一次'],
    头牌: ['最贵', '最好', '最牛', '第一', '冠军', '顶级', '最强'],
    奇葩: ['绝对不知道', '内幕', '秘密', '黑心', '神奇'],
    最差: ['最差', '最烂', '差评', '踩坑', '失败', '后悔', '不值'],
    反差: ['没想到', '居然', '竟然', '却', '反而', '没有', 'vs', '对比'],
    怀旧: ['以前', '过去', '当年', '小时候', '年前'],
    荷尔蒙: ['好看', '帅', '美', '丑', '显瘦', '显高', '下头'],
  };

  for (const element of VIRAL_ELEMENTS) {
    // 跳过不适用的元素
    if (element.only && !element.only.includes(industry)) continue;
    if (element.avoid && element.avoid.includes(industry)) continue;

    const matches: string[] = [];
    const keywords = elementKeywords[element.name] || [];

    for (const keyword of keywords) {
      if (content.includes(keyword)) {
        matches.push(keyword);
      }
    }

    if (matches.length > 0) {
      detectedElements.push({ element, matched: matches });
    }
  }

  // 2. 检查元素是否落在真实素材上
  const allMaterials = [
    ...materials.people,
    ...materials.goods,
    ...materials.places,
    ...materials.moments,
  ].join(' ');

  const grounded = detectedElements.filter(({ element, matched }) => {
    // 成本、人群、反差这些元素只要在内容里提到就算落地（它们本身就是描述方式）
    const alwaysGrounded = ['成本', '人群', '反差'];
    if (alwaysGrounded.includes(element.name)) {
      return true;
    }

    // 其他元素需要至少有一个匹配词出现在真实素材中
    return matched.some(m =>
      allMaterials.includes(m) || content.includes(m)
    );
  });

  // 3. 检测编造的数字、时间、对话
  const fabrications: string[] = [];

  // 编造的具体时间（几点几分）
  if (/\d{1,2}[:：点]\d{1,2}/.test(content)) {
    fabrications.push('具体时间（几点几分）');
  }

  // 编造的具体价格（除非在素材里）
  const priceMatches = content.match(/\d+元|\d+块/g);
  if (priceMatches) {
    for (const price of priceMatches) {
      if (!allMaterials.includes(price)) {
        fabrications.push(`具体价格（${price}）`);
        break;
      }
    }
  }

  // 编造的对话（引号内的完整句子）
  if (/[「『"'](.{10,})[」』"']/.test(content)) {
    fabrications.push('完整对话');
  }

  // 假悬念（出过最…的事）
  if (/出过最.{1,5}的/.test(content)) {
    fabrications.push('假悬念（出过最…的事）');
  }

  // 4. 计算得分
  let score = 0;
  let reason = '';
  let suggestion = '';

  if (detectedElements.length < 2) {
    reason = `只检测到 ${detectedElements.length} 个爆款元素（需要 ≥2 个）`;
    suggestion = `增加爆款元素。已检测到：${detectedElements.map(e => e.element.name).join('、') || '无'}`;
    score = detectedElements.length * 25; // 每个元素25分
  } else if (grounded.length < 2) {
    reason = `只有 ${grounded.length} 个元素落在真实素材上（需要 ≥2 个）`;
    suggestion = `元素要具体到档案里的真实素材。已落地：${grounded.map(e => e.element.name).join('、')}`;
    score = 50 + grounded.length * 10;
  } else if (fabrications.length > 0) {
    reason = `存在编造内容：${fabrications.join('、')}`;
    suggestion = '删除编造的数字、时间、对话，改用【X】或【待确认】占位';
    score = 70;
  } else {
    score = 100;
  }

  const passed = score >= 80;

  return {
    name: '爆点关',
    passed,
    score,
    details: `元素数：${detectedElements.length}，落地数：${grounded.length}，编造项：${fabrications.length}`,
    reason: passed ? undefined : reason,
    suggestion: passed ? undefined : suggestion,
  };
}

/**
 * 路人测试：检查外行能否看懂
 */
export function checkLaypersonTest(input: LaypersonTestInput): QualityCheck {
  const { title, content } = input;
  const text = title + '\n' + content;

  const issues: string[] = [];

  // 1. 检测内行术语（不解释就看不懂的词）
  const jargon = [
    '搭配逻辑',
    '视角',
    '动线',
    '留白',
    '配比',
    '底层逻辑',
    '心智',
    '颗粒度',
    '闭环',
    '抓手',
  ];

  for (const term of jargon) {
    if (text.includes(term)) {
      issues.push(`内行术语：${term}`);
    }
  }

  // 2. 检测专业流程（外行不关心的操作细节）
  if (/先.{2,8}再.{2,8}最后/.test(content)) {
    // 只有在讲"怎么做"时才算，讲"发生了什么"不算
    if (content.includes('准备') || content.includes('流程') || content.includes('步骤')) {
      issues.push('专业流程描述（外行不关心操作细节）');
    }
  }

  // 3. 检测缺少场景（光有观点没有具体事）
  const hasScene = /[，。！？]+(他|她|客人|老板|员工|我|有人|一个|这个).{3,}[，。！？]/.test(
    content
  );
  if (!hasScene && content.length > 50) {
    issues.push('缺少具体场景（只有观点没有具体人和事）');
  }

  // 4. 检测第一句是否说人话
  const firstSentence = title.split(/[，。！？]/)[0];
  if (firstSentence.length > 20 && !/我|你|他|她|客人|老板/.test(firstSentence)) {
    issues.push('开口不是人话（太长且没有人物）');
  }

  // 5. 计算得分
  let score = 100 - issues.length * 20;
  score = Math.max(0, score);

  const passed = score >= 70;

  return {
    name: '路人测试',
    passed,
    score,
    details: `问题数：${issues.length}`,
    reason: passed ? undefined : `外行可能看不懂：${issues.join('；')}`,
    suggestion: passed
      ? undefined
      : '用普通人听得懂的话，讲一件具体的事，别用专业术语和流程描述',
  };
}

/**
 * 本人口吻检测：检查是否像档案里的说话方式
 */
export function checkVoice(input: VoiceCheckInput): QualityCheck {
  const { script, voiceReference } = input;

  const issues: string[] = [];

  // 1. 检测书面语（不像本人说话）
  const writtenPhrases = [
    '众所周知',
    '由此可见',
    '综上所述',
    '由于',
    '因此',
    '从而',
    '以及',
    '进行',
    '实施',
  ];

  for (const phrase of writtenPhrases) {
    if (script.includes(phrase)) {
      issues.push(`书面语：${phrase}`);
    }
  }

  // 2. 检测是否有常用词汇
  const { vocabulary, catchphrases } = voiceReference;
  let vocabScore = 0;

  if (vocabulary.length > 0) {
    const matched = vocabulary.filter(v => script.includes(v));
    vocabScore = matched.length / Math.min(vocabulary.length, 5); // 最多算5个
  }

  // 3. 检测是否有口头禅
  let hasCatchphrase = false;
  if (catchphrases.length > 0) {
    hasCatchphrase = catchphrases.some(c => script.includes(c));
  }

  // 4. 检测落点（结尾是否有让人记住的东西）
  const lastSentences = script.split(/[。！？]/).slice(-3).join('');
  const hasEnding =
    /记住|明白|懂了|学到|下次|以后|别|要|得/.test(lastSentences) ||
    hasCatchphrase;

  if (!hasEnding) {
    issues.push('缺少落点（结尾没有让人记住的东西）');
  }

  // 5. 计算得分
  let score = 70; // 基础分
  score += vocabScore * 15; // 常用词最多加15分
  if (hasCatchphrase) score += 10; // 口头禅加10分
  if (hasEnding) score += 5; // 有落点加5分
  score -= issues.length * 10; // 每个问题扣10分

  score = Math.max(0, Math.min(100, score));

  const passed = score >= 70;

  return {
    name: '本人口吻',
    passed,
    score,
    details: `常用词：${vocabScore.toFixed(1)}，口头禅：${hasCatchphrase ? '有' : '无'}，落点：${hasEnding ? '有' : '无'}`,
    reason: passed ? undefined : `不像本人说话：${issues.join('；')}`,
    suggestion: passed
      ? undefined
      : '用口语化表达，加上常用词汇和口头禅，结尾要有落点',
  };
}

/**
 * 综合质量检查（选题层）
 */
export function checkTopicQuality(input: {
  title: string;
  content: string;
  industry: string;
  materials: BoomGateInput['materials'];
}): QualityCheckResult {
  const checks: QualityCheck[] = [];

  // 1. 爆点关
  const boomCheck = checkBoomGate({
    content: input.title + '\n' + input.content,
    materials: input.materials,
    industry: input.industry,
  });
  checks.push(boomCheck);

  // 2. 路人测试
  const laypersonCheck = checkLaypersonTest({
    title: input.title,
    content: input.content,
    industry: input.industry,
  });
  checks.push(laypersonCheck);

  // 计算总分（加权平均）
  const totalScore = boomCheck.score * 0.6 + laypersonCheck.score * 0.4;

  // 通过标准：总分≥75 且 爆点关≥80
  const passed = totalScore >= 75 && boomCheck.passed;

  // 汇总问题和建议
  const issues = checks.filter(c => !c.passed).map(c => c.reason!);
  const suggestions = checks.filter(c => !c.passed).map(c => c.suggestion!);

  return {
    passed,
    score: Math.round(totalScore),
    checks,
    issues,
    suggestions,
  };
}

/**
 * 综合质量检查（脚本层）
 */
export function checkScriptQuality(input: {
  title: string;
  script: string;
  industry: string;
  materials: BoomGateInput['materials'];
  voiceReference: VoiceCheckInput['voiceReference'];
}): QualityCheckResult {
  const checks: QualityCheck[] = [];

  // 1. 爆点关（检查标题）
  const boomCheck = checkBoomGate({
    content: input.title,
    materials: input.materials,
    industry: input.industry,
  });
  checks.push(boomCheck);

  // 2. 本人口吻
  const voiceCheck = checkVoice({
    script: input.script,
    voiceReference: input.voiceReference,
  });
  checks.push(voiceCheck);

  // 计算总分（加权平均）
  const totalScore = boomCheck.score * 0.4 + voiceCheck.score * 0.6;

  // 通过标准：总分≥75 且 本人口吻≥70
  const passed = totalScore >= 75 && voiceCheck.passed;

  // 汇总问题和建议
  const issues = checks.filter(c => !c.passed).map(c => c.reason!);
  const suggestions = checks.filter(c => !c.passed).map(c => c.suggestion!);

  return {
    passed,
    score: Math.round(totalScore),
    checks,
    issues,
    suggestions,
  };
}
