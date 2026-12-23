/**
 * 素材池管理（2026-12-20）
 *
 * 核心思路：
 * - 方向板块输出时，标注需要什么类型的素材
 * - 选题板块生成时，只用档案里有的真实素材
 * - 强制绑定 materialId，杜绝编造
 */

import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * 真实素材（从档案里来）
 */
export interface RealMaterial {
  id: string;                    // 素材 ID（用于绑定）
  type: MaterialType;            // 素材类型
  content: string;               // 素材内容（事件描述）
  source: string;                // 来源（哪个档案字段）
  tags: string[];                // 标签（用于匹配方向）
  createdAt: string;             // 创建时间
}

/**
 * 素材类型（对应档案里的不同字段）
 */
export type MaterialType =
  | 'customer_story'      // 顾客故事
  | 'conflict'            // 顾客纠纷
  | 'industry_insight'    // 行业内幕
  | 'daily_routine'       // 日常工作
  | 'product_story'       // 产品故事
  | 'business_challenge'  // 经营难题
  | 'success_case'        // 成功案例
  | 'learning_moment';    // 踩坑经历

/**
 * 素材类型标签（用于提示词）
 */
export const MATERIAL_TYPE_LABELS: Record<MaterialType, string> = {
  customer_story: '顾客故事',
  conflict: '顾客纠纷',
  industry_insight: '行业内幕',
  daily_routine: '日常工作',
  product_story: '产品故事',
  business_challenge: '经营难题',
  success_case: '成功案例',
  learning_moment: '踩坑经历',
};

/**
 * 从档案读取真实素材
 */
export async function loadMaterialsFromProfile(
  supabase: SupabaseClient,
  profileId: string
): Promise<RealMaterial[]> {
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', profileId)
    .single();

  if (error || !profile) {
    console.error('读取档案失败:', error);
    return [];
  }

  const materials: RealMaterial[] = [];

  // 从不同字段提取素材
  // TODO: 根据实际档案字段调整
  const fieldMappings: Array<{ field: string; type: MaterialType }> = [
    { field: 'customer_cases', type: 'customer_story' },
    { field: 'conflicts', type: 'conflict' },
    { field: 'industry_secrets', type: 'industry_insight' },
    { field: 'daily_work', type: 'daily_routine' },
    { field: 'product_stories', type: 'product_story' },
    { field: 'challenges', type: 'business_challenge' },
    { field: 'success_stories', type: 'success_case' },
    { field: 'mistakes', type: 'learning_moment' },
  ];

  for (const { field, type } of fieldMappings) {
    const content = profile[field];
    if (typeof content === 'string' && content.trim()) {
      // 按段落分割（每段是一个素材）
      const paragraphs = content
        .split('\n\n')
        .map(p => p.trim())
        .filter(Boolean);

      paragraphs.forEach((para, index) => {
        materials.push({
          id: `${profileId}_${field}_${index}`,
          type,
          content: para,
          source: field,
          tags: extractTags(para),
          createdAt: new Date().toISOString(),
        });
      });
    }
  }

  return materials;
}

/**
 * 从文本提取标签（简单版：提取关键词）
 */
function extractTags(text: string): string[] {
  const keywords = [
    '价格', '质量', '服务', '退款', '投诉', '表扬',
    '老板', '员工', '顾客', '竞争', '成本', '利润',
    '新品', '促销', '节日', '淡季', '旺季',
  ];

  return keywords.filter(kw => text.includes(kw));
}

/**
 * 按类型筛选素材
 */
export function filterMaterialsByType(
  materials: RealMaterial[],
  types: MaterialType[]
): RealMaterial[] {
  return materials.filter(m => types.includes(m.type));
}

/**
 * 按标签筛选素材
 */
export function filterMaterialsByTags(
  materials: RealMaterial[],
  tags: string[]
): RealMaterial[] {
  if (tags.length === 0) return materials;
  return materials.filter(m =>
    tags.some(tag => m.tags.includes(tag) || m.content.includes(tag))
  );
}

/**
 * 检查素材是否足够支撑某个方向
 */
export function checkMaterialSufficiency(
  materials: RealMaterial[],
  requiredCount: number = 10
): { sufficient: boolean; count: number; message: string } {
  const count = materials.length;
  const sufficient = count >= requiredCount;

  return {
    sufficient,
    count,
    message: sufficient
      ? `素材充足（${count} 条）`
      : `素材不足（仅 ${count} 条，建议至少 ${requiredCount} 条）`,
  };
}

/**
 * 方向的素材要求
 */
export interface DirectionMaterialRequirement {
  types: MaterialType[];         // 需要的素材类型
  tags?: string[];              // 可选的标签过滤
  minCount?: number;            // 最少需要几条
}

/**
 * 检查方向是否有足够素材
 */
export function checkDirectionMaterials(
  allMaterials: RealMaterial[],
  requirement: DirectionMaterialRequirement
): {
  available: RealMaterial[];
  sufficient: boolean;
  message: string;
} {
  let filtered = filterMaterialsByType(allMaterials, requirement.types);

  if (requirement.tags && requirement.tags.length > 0) {
    filtered = filterMaterialsByTags(filtered, requirement.tags);
  }

  const minCount = requirement.minCount ?? 10;
  const check = checkMaterialSufficiency(filtered, minCount);

  return {
    available: filtered,
    sufficient: check.sufficient,
    message: check.message,
  };
}

/**
 * 为选题生成素材摘要（放进提示词）
 */
export function buildMaterialSummary(materials: RealMaterial[]): string {
  if (materials.length === 0) {
    return '【警告】当前方向没有可用的真实素材，无法生成选题。请先在档案中补充相关内容。';
  }

  const byType = materials.reduce((acc, m) => {
    if (!acc[m.type]) acc[m.type] = [];
    acc[m.type].push(m);
    return acc;
  }, {} as Record<MaterialType, RealMaterial[]>);

  const lines = Object.entries(byType).map(([type, items]) => {
    const label = MATERIAL_TYPE_LABELS[type as MaterialType];
    return `- ${label}（${items.length} 条）：每条选题必须从这些素材中选一条，标注素材 ID`;
  });

  return `## 可用的真实素材池\n\n${lines.join('\n')}\n\n每个选题必须绑定一个素材 ID，格式：【素材ID: xxx】`;
}

/**
 * 从选题结果中提取素材绑定
 */
export function extractMaterialBinding(topicText: string): string | null {
  const match = topicText.match(/【素材ID[：:]\s*([^\]】]+)】/);
  return match ? match[1].trim() : null;
}

/**
 * 验证选题是否绑定了素材
 */
export function validateTopicMaterial(topicText: string): {
  valid: boolean;
  materialId: string | null;
  error?: string;
} {
  const materialId = extractMaterialBinding(topicText);

  if (!materialId) {
    return {
      valid: false,
      materialId: null,
      error: '选题未绑定真实素材 ID，这是编造的内容',
    };
  }

  return {
    valid: true,
    materialId,
  };
}
