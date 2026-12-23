/**
 * 客户端素材检查（简化版）
 *
 * 从 profile context 中提取素材，不直接访问 Supabase
 */

import type { RealMaterial, MaterialType } from './material-pool';

/**
 * 从档案 context 提取素材（客户端版本）
 */
export function extractMaterialsFromProfile(profile: Record<string, unknown>): RealMaterial[] {
  const materials: RealMaterial[] = [];
  const profileId = String(profile.id || 'unknown');

  // 从不同字段提取素材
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
        .split(/\n\n+/)
        .map(p => p.trim())
        .filter(p => p.length > 20); // 至少 20 个字符才算有效素材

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
 * 从文本提取标签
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
 * 生成素材统计摘要（显示在结果下方）
 */
export function buildMaterialStats(materials: RealMaterial[]): string {
  if (materials.length === 0) {
    return '⚠️ 当前档案没有录入真实素材，建议先在「账号档案」中补充顾客故事、纠纷案例、行业内幕等内容。';
  }

  const byType = materials.reduce((acc, m) => {
    if (!acc[m.type]) acc[m.type] = 0;
    acc[m.type]++;
    return acc;
  }, {} as Record<string, number>);

  const typeLabels: Record<string, string> = {
    customer_story: '顾客故事',
    conflict: '顾客纠纷',
    industry_insight: '行业内幕',
    daily_routine: '日常工作',
    product_story: '产品故事',
    business_challenge: '经营难题',
    success_case: '成功案例',
    learning_moment: '踩坑经历',
  };

  const lines = Object.entries(byType)
    .map(([type, count]) => `${typeLabels[type] || type} ${count} 条`)
    .join('、');

  return `📊 素材池统计：共 ${materials.length} 条真实素材（${lines}）`;
}

/**
 * 检查方向文本中提到的素材类型是否充足
 */
export function checkDirectionMaterialRequirements(
  directionText: string,
  materials: RealMaterial[]
): {
  warnings: string[];
  hasIssues: boolean;
} {
  const warnings: string[] = [];

  // 提取所有方向
  const directions = directionText.split(/### 方向\d+：/).slice(1);

  directions.forEach((dir, index) => {
    const dirNumber = index + 1;

    // 检查是否提到了素材要求
    const materialMatch = dir.match(/\*\*素材要求\*\*[：:]\s*([^\n]+)/);
    if (!materialMatch) {
      warnings.push(`方向${dirNumber}：未标注素材要求`);
      return;
    }

    const requirement = materialMatch[1];

    // 解析需要的素材类型
    const typeMapping: Record<string, MaterialType> = {
      '顾客故事': 'customer_story',
      '顾客纠纷': 'conflict',
      '行业内幕': 'industry_insight',
      '日常工作': 'daily_routine',
      '产品故事': 'product_story',
      '经营难题': 'business_challenge',
      '成功案例': 'success_case',
      '踩坑经历': 'learning_moment',
    };

    const requiredTypes: MaterialType[] = [];
    for (const [label, type] of Object.entries(typeMapping)) {
      if (requirement.includes(label)) {
        requiredTypes.push(type);
      }
    }

    if (requiredTypes.length === 0) {
      warnings.push(`方向${dirNumber}：素材要求格式不正确`);
      return;
    }

    // 检查档案里该类素材的数量
    const availableMaterials = materials.filter(m => requiredTypes.includes(m.type));
    const minRequired = 10;

    if (availableMaterials.length < minRequired) {
      const dirTitle = dir.match(/^([^\n]+)/)?.[1] || `方向${dirNumber}`;
      warnings.push(
        `${dirTitle}：素材不足（仅 ${availableMaterials.length} 条，建议至少 ${minRequired} 条）`
      );
    }
  });

  return {
    warnings,
    hasIssues: warnings.length > 0,
  };
}
