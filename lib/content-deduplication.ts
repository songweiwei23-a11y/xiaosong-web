/**
 * 防重复机制升级
 *
 * 【背景】
 * 12-04 记忆：方向重复 37% 根因：清单进提示词无效、核对整行比漏、梯子跨批不记
 * 12-14 方案：代码层记忆+裂变格
 *
 * 【改进点】
 * 1. content-memory 记录：栏目名 + 核心看点 + 元素组合
 * 2. 代码排序：少用的素材排前面
 * 3. 母本轮换：从前30条轮换，不总用同一批
 * 4. 出稿后标黄提示（不自动重写）
 */

/** 内容记忆条目 */
export interface ContentMemoryItem {
  /** 唯一标识 */
  id: string;
  /** 类型：栏目/方向/选题/脚本 */
  type: 'column' | 'direction' | 'topic' | 'script';
  /** 内容（标题或核心描述） */
  content: string;
  /** 爆款元素组合 */
  elements: string[];
  /** 核心看点/钩子 */
  hook?: string;
  /** 使用的素材（人货场） */
  materials?: {
    people?: string[];
    goods?: string[];
    places?: string[];
  };
  /** 脚本结构（如果是脚本） */
  structure?: string;
  /** 创建时间 */
  createdAt: string;
  /** 用户ID */
  userId: string;
  /** 档案ID */
  profileId?: string;
}

/** 重复检测结果 */
export interface DuplicationCheckResult {
  /** 是否重复 */
  isDuplicate: boolean;
  /** 重复分数（0-100，越高越重复） */
  score: number;
  /** 匹配到的历史记录 */
  matchedItems: Array<{
    item: ContentMemoryItem;
    similarity: number;
    reason: string;
  }>;
  /** 建议 */
  suggestion?: string;
}

/** 素材使用频率统计 */
export interface MaterialUsageStats {
  /** 素材名称 */
  name: string;
  /** 使用次数 */
  count: number;
  /** 最后使用时间 */
  lastUsed: string;
}

/**
 * 检测内容是否重复
 */
export function checkDuplication(
  newItem: Omit<ContentMemoryItem, 'id' | 'createdAt' | 'userId'>,
  history: ContentMemoryItem[],
  options: {
    /** 只检查同类型 */
    sameTypeOnly?: boolean;
    /** 相似度阈值（0-1） */
    threshold?: number;
    /** 检查多少条历史记录 */
    checkRecentN?: number;
  } = {}
): DuplicationCheckResult {
  const { sameTypeOnly = true, threshold = 0.7, checkRecentN = 50 } = options;

  // 过滤历史记录
  let filteredHistory = history;
  if (sameTypeOnly) {
    filteredHistory = history.filter(h => h.type === newItem.type);
  }

  // 只检查最近N条
  const recentHistory = filteredHistory.slice(-checkRecentN);

  const matches: DuplicationCheckResult['matchedItems'] = [];

  for (const item of recentHistory) {
    let similarity = 0;
    const reasons: string[] = [];

    // 1. 内容文本相似度（40%权重）
    const textSim = calculateTextSimilarity(newItem.content, item.content);
    similarity += textSim * 0.4;
    if (textSim > 0.7) {
      reasons.push(`标题相似度 ${(textSim * 100).toFixed(0)}%`);
    }

    // 2. 爆款元素组合相同（30%权重）
    const elementSim = calculateElementSimilarity(newItem.elements, item.elements);
    similarity += elementSim * 0.3;
    if (elementSim > 0.7) {
      reasons.push(`元素组合相同（${newItem.elements.join('+')}）`);
    }

    // 3. 核心看点相似（20%权重）
    if (newItem.hook && item.hook) {
      const hookSim = calculateTextSimilarity(newItem.hook, item.hook);
      similarity += hookSim * 0.2;
      if (hookSim > 0.7) {
        reasons.push(`看点相似`);
      }
    }

    // 4. 素材重复（10%权重）
    if (newItem.materials && item.materials) {
      const materialSim = calculateMaterialSimilarity(newItem.materials, item.materials);
      similarity += materialSim * 0.1;
      if (materialSim > 0.8) {
        reasons.push(`使用了相同的素材`);
      }
    }

    if (similarity >= threshold && reasons.length > 0) {
      matches.push({
        item,
        similarity,
        reason: reasons.join('；'),
      });
    }
  }

  // 按相似度降序排列
  matches.sort((a, b) => b.similarity - a.similarity);

  const isDuplicate = matches.length > 0;
  const maxScore = matches.length > 0 ? matches[0].similarity * 100 : 0;

  return {
    isDuplicate,
    score: maxScore,
    matchedItems: matches.slice(0, 3), // 最多返回3个匹配项
    suggestion: isDuplicate
      ? `与之前的「${matches[0].item.content}」重复度 ${maxScore.toFixed(0)}%，建议换素材或角度`
      : undefined,
  };
}

/**
 * 统计素材使用频率
 */
export function calculateMaterialUsage(history: ContentMemoryItem[]): {
  people: MaterialUsageStats[];
  goods: MaterialUsageStats[];
  places: MaterialUsageStats[];
} {
  const stats = {
    people: new Map<string, { count: number; lastUsed: string }>(),
    goods: new Map<string, { count: number; lastUsed: string }>(),
    places: new Map<string, { count: number; lastUsed: string }>(),
  };

  for (const item of history) {
    if (!item.materials) continue;

    // 统计人物
    if (item.materials.people) {
      for (const person of item.materials.people) {
        const current = stats.people.get(person) || { count: 0, lastUsed: '' };
        stats.people.set(person, {
          count: current.count + 1,
          lastUsed: item.createdAt,
        });
      }
    }

    // 统计货品
    if (item.materials.goods) {
      for (const good of item.materials.goods) {
        const current = stats.goods.get(good) || { count: 0, lastUsed: '' };
        stats.goods.set(good, {
          count: current.count + 1,
          lastUsed: item.createdAt,
        });
      }
    }

    // 统计场景
    if (item.materials.places) {
      for (const place of item.materials.places) {
        const current = stats.places.get(place) || { count: 0, lastUsed: '' };
        stats.places.set(place, {
          count: current.count + 1,
          lastUsed: item.createdAt,
        });
      }
    }
  }

  // 转换为数组并排序（按使用次数升序，少用的在前）
  const toArray = (map: Map<string, { count: number; lastUsed: string }>): MaterialUsageStats[] =>
    Array.from(map.entries())
      .map(([name, { count, lastUsed }]) => ({ name, count, lastUsed }))
      .sort((a, b) => a.count - b.count);

  return {
    people: toArray(stats.people),
    goods: toArray(stats.goods),
    places: toArray(stats.places),
  };
}

/**
 * 轮换母本：从前N条中随机选择，避免总用同一批
 */
export function rotateTemplates<T extends { id: string }>(
  templates: T[],
  options: {
    /** 从前N条中选 */
    topN?: number;
    /** 选几条 */
    limit?: number;
    /** 已使用的ID（优先排除） */
    usedIds?: string[];
    /** 随机种子（用于可复现） */
    seed?: string;
  } = {}
): T[] {
  const { topN = 30, limit = 5, usedIds = [], seed } = options;

  // 过滤掉已使用的
  const unused = templates.filter(t => !usedIds.includes(t.id));

  // 如果未使用的不够，补充已使用的
  const pool = unused.length >= topN ? unused : [...unused, ...templates.filter(t => usedIds.includes(t.id))];

  // 取前N条
  const topN_items = pool.slice(0, topN);

  // 随机打乱
  const shuffled = seed ? seededShuffle(topN_items, seed) : shuffle(topN_items);

  // 取前limit条
  return shuffled.slice(0, limit);
}

/** 文本相似度计算（简化版，基于字符重叠） */
function calculateTextSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;

  const cleanA = a.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
  const cleanB = b.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();

  if (cleanA.length === 0 || cleanB.length === 0) return 0;

  // 计算公共子串长度
  let maxMatch = 0;
  for (let i = 0; i < cleanA.length; i++) {
    for (let j = 0; j < cleanB.length; j++) {
      let k = 0;
      while (
        i + k < cleanA.length &&
        j + k < cleanB.length &&
        cleanA[i + k] === cleanB[j + k]
      ) {
        k++;
      }
      maxMatch = Math.max(maxMatch, k);
    }
  }

  return maxMatch / Math.max(cleanA.length, cleanB.length);
}

/** 元素组合相似度 */
function calculateElementSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0 || b.length === 0) return 0;

  const setA = new Set(a);
  const setB = new Set(b);

  const intersection = new Set([...setA].filter(x => setB.has(x)));
  const union = new Set([...setA, ...setB]);

  return intersection.size / union.size;
}

/** 素材重复度 */
function calculateMaterialSimilarity(
  a: ContentMemoryItem['materials'],
  b: ContentMemoryItem['materials']
): number {
  if (!a || !b) return 0;

  const allA = [...(a.people || []), ...(a.goods || []), ...(a.places || [])];
  const allB = [...(b.people || []), ...(b.goods || []), ...(b.places || [])];

  if (allA.length === 0 && allB.length === 0) return 0;
  if (allA.length === 0 || allB.length === 0) return 0;

  const setA = new Set(allA);
  const setB = new Set(allB);

  const intersection = new Set([...setA].filter(x => setB.has(x)));

  return intersection.size / Math.max(setA.size, setB.size);
}

/** 数组打乱（Fisher-Yates） */
function shuffle<T>(array: T[]): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** 可复现的随机打乱 */
function seededShuffle<T>(array: T[], seed: string): T[] {
  const result = [...array];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = ((hash << 5) - hash) + seed.charCodeAt(i);
    hash = hash & hash;
  }

  for (let i = result.length - 1; i > 0; i--) {
    hash = (hash * 1103515245 + 12345) & 0x7fffffff;
    const j = hash % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}
