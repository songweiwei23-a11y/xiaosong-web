/**
 * 方向板块增强：素材检查（2026-12-20）
 *
 * 在原有的 lib/direction.ts 基础上，增加素材检查能力
 */

import type { DirectionMaterialRequirement, RealMaterial } from './material-pool';
import { checkDirectionMaterials, MATERIAL_TYPE_LABELS } from './material-pool';

/**
 * 方向输出（增强版）
 */
export interface EnhancedDirectionOutput {
  columnName: string;              // 栏目名称
  seriesRule: string;              // 系列规则
  shootingFormat: string;          // 拍摄形式
  purpose: string;                 // 视频目的
  materialRequirement: {           // 素材要求
    types: string[];              // 需要的素材类型（给用户看的文字）
    count: number;                // 档案里有多少条
    sufficient: boolean;          // 是否足够
  };
  core: string;                    // 核心思路
  difficulty: string;              // 难度
}

/**
 * 解析方向文本中的素材要求
 */
export function parseMaterialRequirement(directionText: string): DirectionMaterialRequirement | null {
  // 从方向文本中提取素材类型
  const typeMapping: Record<string, string[]> = {
    '顾客': ['customer_story', 'conflict'],
    '纠纷': ['conflict'],
    '冲突': ['conflict'],
    '投诉': ['conflict'],
    '行业': ['industry_insight'],
    '内幕': ['industry_insight'],
    '秘密': ['industry_insight'],
    '日常': ['daily_routine'],
    '工作': ['daily_routine'],
    '后厨': ['daily_routine'],
    '产品': ['product_story'],
    '新品': ['product_story'],
    '经营': ['business_challenge'],
    '难题': ['business_challenge'],
    '挑战': ['business_challenge'],
    '成功': ['success_case'],
    '案例': ['success_case'],
    '踩坑': ['learning_moment'],
    '教训': ['learning_moment'],
  };

  const types = new Set<string>();
  const lowerText = directionText.toLowerCase();

  for (const [keyword, materialTypes] of Object.entries(typeMapping)) {
    if (lowerText.includes(keyword)) {
      materialTypes.forEach(t => types.add(t));
    }
  }

  if (types.size === 0) {
    // 默认：所有类型都可以
    return null;
  }

  return {
    types: Array.from(types) as any[],
    minCount: 10,
  };
}

/**
 * 给方向文本增加素材检查信息
 */
export function enhanceDirectionWithMaterialCheck(
  directionText: string,
  allMaterials: RealMaterial[]
): string {
  // 解析每个方向（以 ### 开头）
  const sections = directionText.split(/(?=### 方向\d+：)/);

  const enhanced = sections.map(section => {
    if (!section.trim() || !section.startsWith('###')) {
      return section;
    }

    // 提取素材要求
    const requirement = parseMaterialRequirement(section);

    if (!requirement) {
      // 无法识别素材类型，跳过
      return section;
    }

    // 检查素材
    const check = checkDirectionMaterials(allMaterials, requirement);

    // 在方向末尾添加素材检查信息
    const statusEmoji = check.sufficient ? '✅' : '⚠️';
    const materialInfo = `\n\n**素材检查** ${statusEmoji}：${check.message}\n需要的素材类型：${requirement.types.map(t => MATERIAL_TYPE_LABELS[t as any] || t).join('、')}`;

    return section + materialInfo;
  });

  return enhanced.join('');
}

/**
 * 构建方向提示词时增加素材要求说明
 */
export function buildMaterialRequirementPrompt(): string {
  return `
## 素材检查要求

每个方向必须明确标注：
- **需要的素材类型**：从以下类型中选择一个或多个：
  ${Object.entries(MATERIAL_TYPE_LABELS).map(([k, v]) => `  - ${v}`).join('\n')}
- 在「内容方向」部分说明从哪类素材取材
- 系统会自动检查档案里该类素材的数量，不足 10 条的会标记为「素材不足」

示例：
### 方向1：顾客纠纷系列
- **内容方向**：从真实顾客纠纷素材中选取，每期一个纠纷案例 + 我的处理方式
- **需要的素材类型**：顾客纠纷
`.trim();
}

/**
 * 检查生成的方向是否包含素材要求
 */
export function validateDirectionOutput(directionText: string): {
  valid: boolean;
  issues: string[];
} {
  const issues: string[] = [];

  // 检查是否有方向
  if (!directionText.includes('### 方向')) {
    issues.push('输出中没有找到方向（格式应为：### 方向1：）');
    return { valid: false, issues };
  }

  // 提取所有方向
  const directions = directionText.split(/### 方向\d+：/).slice(1);

  directions.forEach((dir, index) => {
    const dirNumber = index + 1;

    // 检查是否有「内容方向」
    if (!dir.includes('**内容方向**')) {
      issues.push(`方向${dirNumber}：缺少「内容方向」字段`);
    }

    // 检查是否提到了取材来源
    const hasSource = /从.+素材|取材于|基于.+真实/i.test(dir);
    if (!hasSource) {
      issues.push(`方向${dirNumber}：未说明从哪类素材取材`);
    }
  });

  return {
    valid: issues.length === 0,
    issues,
  };
}
