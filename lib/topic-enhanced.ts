/**
 * 选题板块增强：强制素材绑定（2026-12-20）
 *
 * 核心改造：
 * 1. 生成选题前先加载素材池
 * 2. 提示词中明确要求每个选题绑定素材 ID
 * 3. 生成后验证每个选题是否有素材绑定
 * 4. 未绑定的选题标记为"编造内容"，不可用
 */

import type { RealMaterial } from './material-pool';
import {
  buildMaterialSummary,
  extractMaterialBinding,
  validateTopicMaterial
} from './material-pool';

/**
 * 选题输出（增强版）
 */
export interface EnhancedTopicOutput {
  title: string;                   // 标题
  opening: string;                 // 开口
  event: string;                   // 事件梗概
  materialId: string | null;       // 绑定的素材 ID
  materialValid: boolean;          // 素材绑定是否有效
  viralElements: string[];         // 爆款元素
  error?: string;                  // 验证错误
}

/**
 * 构建选题提示词（增加素材绑定要求）
 */
export function buildTopicPromptWithMaterials(
  originalPrompt: string,
  materials: RealMaterial[]
): string {
  const materialSummary = buildMaterialSummary(materials);

  // 在原提示词前面插入素材要求
  const enhancedPrompt = `
${materialSummary}

## 重要规则：每个选题必须绑定真实素材

每个选题必须：
1. 从上面的素材池中选择一条素材作为基础
2. 在选题文本中标注【素材ID: xxx】（xxx 是素材的 ID）
3. 不允许编造事件、数字、人物
4. 爆款元素必须落在素材本身的真实内容上

示例格式：
### 选题1：上海阿姨让我进货榴莲
【素材ID: profile123_customer_cases_5】

**开口**：昨天来了个上海阿姨...

---

${originalPrompt}
`.trim();

  return enhancedPrompt;
}

/**
 * 解析选题结果，提取素材绑定
 */
export function parseTopicsWithMaterials(
  topicText: string
): EnhancedTopicOutput[] {
  const topics: EnhancedTopicOutput[] = [];

  // 按 ### 选题 分割
  const sections = topicText.split(/(?=### 选题\d+[：:])/);

  for (const section of sections) {
    if (!section.trim() || !section.includes('### 选题')) {
      continue;
    }

    // 提取标题
    const titleMatch = section.match(/### 选题\d+[：:]\s*(.+)/);
    if (!titleMatch) continue;

    const title = titleMatch[1].trim();

    // 提取开口
    const openingMatch = section.match(/\*\*开口\*\*[：:]\s*(.+?)(?=\n\n|\*\*|$)/s);
    const opening = openingMatch ? openingMatch[1].trim() : '';

    // 提取事件
    const eventMatch = section.match(/\*\*事件\*\*[：:]\s*(.+?)(?=\n\n|\*\*|$)/s);
    const event = eventMatch ? eventMatch[1].trim() : '';

    // 验证素材绑定
    const validation = validateTopicMaterial(section);

    // 提取爆款元素
    const elementsMatch = section.match(/\*\*爆款元素\*\*[：:]\s*(.+?)(?=\n\n|\*\*|$)/s);
    const elementsText = elementsMatch ? elementsMatch[1].trim() : '';
    const viralElements = elementsText
      .split(/[、,，]/)
      .map(e => e.trim())
      .filter(Boolean);

    topics.push({
      title,
      opening,
      event,
      materialId: validation.materialId,
      materialValid: validation.valid,
      viralElements,
      error: validation.error,
    });
  }

  return topics;
}

/**
 * 检查生成的选题质量
 */
export function checkTopicQuality(topics: EnhancedTopicOutput[]): {
  total: number;
  valid: number;
  invalid: number;
  issues: string[];
} {
  const issues: string[] = [];
  let valid = 0;
  let invalid = 0;

  topics.forEach((topic, index) => {
    const topicNumber = index + 1;

    if (!topic.materialValid) {
      invalid++;
      issues.push(`选题${topicNumber}「${topic.title}」：${topic.error || '未绑定素材'}`);
    } else {
      valid++;
    }

    // 检查是否有开口
    if (!topic.opening || topic.opening.length < 10) {
      issues.push(`选题${topicNumber}「${topic.title}」：开口过短或缺失`);
    }

    // 检查是否有爆款元素
    if (topic.viralElements.length === 0) {
      issues.push(`选题${topicNumber}「${topic.title}」：未标注爆款元素`);
    }
  });

  return {
    total: topics.length,
    valid,
    invalid,
    issues,
  };
}

/**
 * 生成质量报告（显示在结果下方）
 */
export function buildQualityReport(topics: EnhancedTopicOutput[]): string {
  const check = checkTopicQuality(topics);

  if (check.invalid === 0 && check.issues.length === 0) {
    return `✅ 质量检查通过：${check.total} 条选题全部绑定了真实素材`;
  }

  const lines = [
    `⚠️ 质量检查：`,
    `- 总计 ${check.total} 条选题`,
    `- ✅ 有效 ${check.valid} 条（已绑定素材）`,
    check.invalid > 0 ? `- ❌ 无效 ${check.invalid} 条（未绑定素材，疑似编造）` : '',
    '',
    '问题详情：',
    ...check.issues.map(issue => `- ${issue}`),
  ].filter(Boolean);

  return lines.join('\n');
}

/**
 * 过滤出有效选题（已绑定素材的）
 */
export function filterValidTopics(topics: EnhancedTopicOutput[]): EnhancedTopicOutput[] {
  return topics.filter(t => t.materialValid && t.materialId);
}

/**
 * 检查素材池是否足够
 */
export function checkMaterialPoolSufficiency(
  materials: RealMaterial[],
  requiredCount: number
): {
  sufficient: boolean;
  message: string;
} {
  const hasEnough = materials.length >= requiredCount;

  return {
    sufficient: hasEnough,
    message: hasEnough
      ? `素材池充足（${materials.length} 条素材，可生成 ${requiredCount} 条选题）`
      : `⚠️ 素材不足：仅 ${materials.length} 条素材，建议至少 ${requiredCount} 条。请先在档案中补充相关内容。`,
  };
}
