/**
 * 真事库空时的兜底方案
 *
 * 【问题】
 * 12-14 验证：三个号真事库全空，方向几乎全是追问卡
 * 新号、真事少的号无法出大流量内容
 *
 * 【分层兜底策略】
 * 1. 档案真事 ≥ 10 条/类 → 直接出事卡
 * 2. 档案真事 3-9 条 → 出事卡 + 追问卡（补充素材）
 * 3. 档案真事 < 3 条 → 只出追问卡 + 知识型保底
 *
 * 【知识型保底】
 * 以下三类不需要具体顾客故事，能用行业常识：
 * - 行业避坑（变现型）
 * - 懒人学习（变现型）
 * - 推荐建议（变现型）
 */

/** 真事库素材统计 */
export interface MaterialStats {
  /** 人物素材数量（按类别） */
  people: Record<string, number>;
  /** 货品素材数量 */
  goods: number;
  /** 场景素材数量 */
  places: number;
  /** 人群时刻数量 */
  moments: number;
  /** 总计 */
  total: number;
}

/** 兜底策略级别 */
export type FallbackLevel = 'full' | 'partial' | 'minimal';

/**
 * 判断应该使用哪个兜底级别
 */
export function determineFallbackLevel(stats: MaterialStats): FallbackLevel {
  const { people, goods, places, moments } = stats;

  // 计算人物素材总数
  const peopleCount = Object.values(people).reduce((sum, count) => sum + count, 0);

  // 判断每类素材是否充足
  const hasEnoughPeople = peopleCount >= 10;
  const hasEnoughGoods = goods >= 5;
  const hasEnoughPlaces = places >= 3;
  const hasEnoughMoments = moments >= 5;

  // 完整素材：所有类别都充足
  if (hasEnoughPeople && hasEnoughGoods && hasEnoughPlaces && hasEnoughMoments) {
    return 'full';
  }

  // 部分素材：至少有一类充足
  const totalCount = peopleCount + goods + places + moments;
  if (totalCount >= 10) {
    return 'partial';
  }

  // 最小素材：几乎没有
  return 'minimal';
}

/** 知识型保底模板（不需要具体顾客故事） */
export const KNOWLEDGE_FALLBACK_TEMPLATES = [
  {
    type: 'avoid_pitfall' as const,
    name: '行业避坑',
    purpose: '变现型',
    structure: '案例引入 → 提炼方法 → 普通人怎么用',
    examples: [
      '装修最不值得花钱的3个地方',
      '买车千万别选这几个配置',
      '开店最容易踩的5个坑',
    ],
    requirements: [
      '需要：行业常识、常见错误',
      '不需要：具体顾客的真实案例',
    ],
  },
  {
    type: 'lazy_learning' as const,
    name: '懒人学习',
    purpose: '变现型',
    structure: '低门槛承诺 → 演示 → 立即验证 → 延伸',
    examples: [
      '3分钟学会看户型图',
      '5秒判断衣服质量好坏',
      '1招辨别真假翡翠',
    ],
    requirements: [
      '需要：专业技巧、判断方法',
      '不需要：长期客户关系',
    ],
  },
  {
    type: 'recommendation' as const,
    name: '推荐建议',
    purpose: '变现型',
    structure: '圈人 → 清单 → 每项理由 → 适用与不适用',
    examples: [
      '新手开店必买的5样设备',
      '冬天最值得买的3件衣服',
      '预算3000最适合的手机',
    ],
    requirements: [
      '需要：产品知识、使用场景',
      '不需要：顾客购买记录',
    ],
  },
];

/**
 * 获取兜底提示（告诉用户为什么出不来好内容）
 */
export function getFallbackHint(level: FallbackLevel, stats: MaterialStats): {
  level: FallbackLevel;
  message: string;
  suggestions: string[];
} {
  if (level === 'full') {
    return {
      level: 'full',
      message: '素材充足，可以生成高质量内容',
      suggestions: [],
    };
  }

  if (level === 'partial') {
    const gaps: string[] = [];
    const peopleCount = Object.values(stats.people).reduce((sum, count) => sum + count, 0);

    if (peopleCount < 10) {
      gaps.push('人物素材不足（建议 ≥10 个）');
    }
    if (stats.goods < 5) {
      gaps.push('货品素材不足（建议 ≥5 个）');
    }
    if (stats.places < 3) {
      gaps.push('场景素材不足（建议 ≥3 个）');
    }
    if (stats.moments < 5) {
      gaps.push('人群时刻不足（建议 ≥5 个）');
    }

    return {
      level: 'partial',
      message: '素材部分充足，可以出一些内容，但补充素材能生成更多方向',
      suggestions: gaps.map(gap => `📌 ${gap}`),
    };
  }

  // minimal
  return {
    level: 'minimal',
    message: '档案素材较少，当前主要提供知识型内容和追问卡',
    suggestions: [
      '💡 补充真实客户故事（至少 10 个）',
      '💡 补充主营商品/服务（至少 5 个）',
      '💡 补充经营场景（至少 3 个）',
      '💡 补充客户常问的问题（至少 5 个）',
      '',
      '📖 知识型内容（行业避坑、懒人学习、推荐建议）不需要具体顾客故事也能拍',
      '❓ 追问卡会引导你补充素材，拍完后能生成更好的内容',
    ],
  };
}

/**
 * 根据兜底级别调整生成策略
 */
export function adjustGenerationStrategy(level: FallbackLevel): {
  enableEventCards: boolean;
  enableQuestionCards: boolean;
  enableKnowledgeFallback: boolean;
  knowledgeTemplates: typeof KNOWLEDGE_FALLBACK_TEMPLATES;
  eventCardRatio: number;
  questionCardRatio: number;
} {
  switch (level) {
    case 'full':
      return {
        enableEventCards: true,
        enableQuestionCards: true,
        enableKnowledgeFallback: false,
        knowledgeTemplates: [],
        eventCardRatio: 0.8, // 80% 事卡
        questionCardRatio: 0.2, // 20% 追问卡
      };

    case 'partial':
      return {
        enableEventCards: true,
        enableQuestionCards: true,
        enableKnowledgeFallback: true,
        knowledgeTemplates: KNOWLEDGE_FALLBACK_TEMPLATES,
        eventCardRatio: 0.5, // 50% 事卡
        questionCardRatio: 0.3, // 30% 追问卡
        // 20% 知识型保底
      };

    case 'minimal':
      return {
        enableEventCards: false,
        enableQuestionCards: true,
        enableKnowledgeFallback: true,
        knowledgeTemplates: KNOWLEDGE_FALLBACK_TEMPLATES,
        eventCardRatio: 0, // 0% 事卡
        questionCardRatio: 0.5, // 50% 追问卡
        // 50% 知识型保底
      };
  }
}

/**
 * 生成知识型保底内容的提示词片段
 */
export function buildKnowledgeFallbackPrompt(industry: string): string {
  const lines = [
    '【知识型保底内容】',
    '当档案素材较少时，可以出以下三类不需要具体顾客故事的内容：\n',
  ];

  for (const template of KNOWLEDGE_FALLBACK_TEMPLATES) {
    lines.push(`${template.name}（${template.purpose}）`);
    lines.push(`结构：${template.structure}`);
    lines.push(`示例：${template.examples.join('、')}`);
    lines.push(`要求：${template.requirements.join('；')}\n`);
  }

  lines.push('这三类内容用行业常识即可创作，不需要等档案补充。\n');

  return lines.join('\n');
}
