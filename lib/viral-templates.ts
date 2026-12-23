/**
 * 真实爆款母本库（Viral Templates）
 *
 * 【为什么需要这个库】
 * 2026-11-27 产品方判定：线上生成的 44 条选题全部不达标。
 * 根本原因：模型凭感觉生成，没有真实爆款当锚点。
 *
 * 【这个库是什么】
 * 存储真实爆款视频的标题、数据、元素标注，作为生成时的参考锚点。
 * 来源：对标插件自动采集 + 人工筛选验证。
 *
 * 【如何使用】
 * 1. 规划层：用「栏目型母本」（可追更的系列）
 * 2. 方向层：用「事件型母本」（单期爆款）
 * 3. 选题层：用「标题型母本」（开口+看点）
 *
 * 【数据结构】
 * - 每条母本包含：标题、点赞数、评论数、行业、爆款元素、核心看点
 * - 按行业分类存储，支持按元素检索
 * - 定期更新（对标插件自动采集）
 */

/** 爆款母本类型 */
export type TemplateType = 'column' | 'event' | 'title';

/** 爆款母本 */
export interface ViralTemplate {
  /** 唯一标识 */
  id: string;
  /** 类型：栏目型/事件型/标题型 */
  type: TemplateType;
  /** 标题（真实爆款的标题） */
  title: string;
  /** 行业/赛道 */
  industry: string;
  /** 点赞数（万） */
  likes: number;
  /** 评论数 */
  comments?: number;
  /** 爆款元素（从八大元素中标注） */
  elements: string[];
  /** 核心看点（一句话总结为什么爆） */
  hook: string;
  /** 开口方式（前3秒说了什么） */
  opening?: string;
  /** 账号类型（个人/商家） */
  accountType?: 'personal' | 'business';
  /** 账号阶段（新号/成长/成熟） */
  stage?: 'new' | 'growing' | 'mature';
  /** 数据来源（平台） */
  platform: 'douyin' | 'xiaohongshu' | 'kuaishou';
  /** 采集时间 */
  collectedAt: string;
  /** 是否人工验证 */
  verified: boolean;
  /** 备注 */
  notes?: string;
}

/** 母本库存储接口 */
export interface TemplateRepository {
  /** 按行业获取母本 */
  getByIndustry(industry: string, limit?: number): ViralTemplate[];
  /** 按元素获取母本 */
  getByElement(element: string, limit?: number): ViralTemplate[];
  /** 按类型获取母本 */
  getByType(type: TemplateType, limit?: number): ViralTemplate[];
  /** 组合查询 */
  query(options: {
    industry?: string;
    elements?: string[];
    type?: TemplateType;
    minLikes?: number;
    limit?: number;
  }): ViralTemplate[];
  /** 添加母本 */
  add(template: Omit<ViralTemplate, 'id'>): string;
  /** 批量添加 */
  addBatch(templates: Omit<ViralTemplate, 'id'>[]): string[];
}

/**
 * 示例母本数据（初始数据集）
 *
 * 【数据来源】
 * 1. 从记忆文件中提取的真实案例
 * 2. 产品方认可的爆款标题
 * 3. 知识库中的正例
 *
 * 【扩充计划】
 * 1. 对标插件自动采集（每天更新）
 * 2. 每个行业至少 100 条母本
 * 3. 定期清理过时数据（6个月以上）
 */
export const SAMPLE_VIRAL_TEMPLATES: Omit<ViralTemplate, 'id'>[] = [
  // ===== 餐饮 - 地摊/小吃 =====
  {
    type: 'title',
    title: '工地10元30多样菜，1块钱啤酒随便喝',
    industry: '餐饮',
    likes: 26.8,
    elements: ['成本', '人群', '头牌'],
    hook: '极致性价比（10元30样）+ 具体数字（1块啤酒）+ 场景（工地）',
    opening: '工地旁边这家小店，10块钱能吃什么？',
    accountType: 'business',
    platform: 'douyin',
    collectedAt: '2026-11-27',
    verified: true,
    notes: '12-14 样张4.2 产品方认可的"元素用得够爆"案例',
  },
  {
    type: 'title',
    title: '客人点了菜单上没有的菜，老板现场试着做',
    industry: '餐饮',
    likes: 28.6,
    elements: ['反差', '人群'],
    hook: '反差（点了→没有）+ 现场感（试着做）',
    opening: '今天有个客人点了个我们从来没做过的东西',
    accountType: 'business',
    platform: 'douyin',
    collectedAt: '2026-12-14',
    verified: true,
    notes: '12-14 方向层母本参考',
  },
  {
    type: 'title',
    title: '路边摊老板被客人难住了，当场不知道怎么办',
    industry: '餐饮',
    likes: 19.2,
    elements: ['反差', '人群'],
    hook: '身份反差（老板被难住）+ 冲突（不知道怎么办）',
    opening: '今天碰到个难题',
    accountType: 'business',
    platform: 'douyin',
    collectedAt: '2026-12-14',
    verified: true,
  },

  // ===== 餐饮 - 栏目型 =====
  {
    type: 'column',
    title: '顾客要这个我还真没有',
    industry: '餐饮',
    likes: 15.3,
    elements: ['反差', '人群'],
    hook: '反差（要的→没有）+ 可追更（每次不同客人不同要求）',
    opening: '又有客人点了我们没准备的东西',
    accountType: 'business',
    stage: 'new',
    platform: 'douyin',
    collectedAt: '2026-12-14',
    verified: true,
    notes: '栏目型母本：每期可以换不同的"没有"',
  },

  // ===== 服装 - 大码女装 =====
  {
    type: 'title',
    title: '168斤的我试穿这件连衣裙，效果居然...',
    industry: '服装',
    likes: 22.1,
    elements: ['人群', '反差', '荷尔蒙'],
    hook: '圈人群（168斤）+ 反差（居然）+ 身材焦虑',
    opening: '作为一个168斤的女生',
    accountType: 'business',
    platform: 'douyin',
    collectedAt: '2026-12-14',
    verified: false,
    notes: '知识库课程原例，需要换成真实客户案例',
  },

  // ===== 家居 - 全屋定制 =====
  {
    type: 'title',
    title: '6000平展厅一个人守，这个行业真的...',
    industry: '家居',
    likes: 12.7,
    elements: ['成本', '最差', '奇葩'],
    hook: '规模（6000平）+ 人力成本（一个人）+ 行业内幕',
    opening: '我一个人守这么大的展厅',
    accountType: 'business',
    platform: 'douyin',
    collectedAt: '2026-12-14',
    verified: false,
    notes: '待核实：是否真是一个人守6000平，还是拍视频一个人',
  },

  // ===== 通用 - 避坑类 =====
  {
    type: 'event',
    title: '装修最不值得花钱的3个地方',
    industry: '家居',
    likes: 31.5,
    elements: ['成本', '最差'],
    hook: '避坑（不值得）+ 具体数字（3个）+ 节省成本',
    opening: '装修别在这3个地方浪费钱',
    accountType: 'business',
    platform: 'douyin',
    collectedAt: '2026-11-27',
    verified: true,
    notes: '知识型保底模板：行业避坑',
  },
];

/**
 * 内存版本的母本仓库（开发阶段使用）
 *
 * TODO: 后续迁移到 Supabase 表 `viral_templates`
 * - 支持大规模数据存储
 * - 支持向量检索
 - 支持定期更新
 */
export class InMemoryTemplateRepository implements TemplateRepository {
  private templates: ViralTemplate[] = [];
  private nextId = 1;

  constructor(initialData: Omit<ViralTemplate, 'id'>[] = SAMPLE_VIRAL_TEMPLATES) {
    this.templates = initialData.map(t => ({
      ...t,
      id: `tpl_${this.nextId++}`,
    }));
  }

  getByIndustry(industry: string, limit = 10): ViralTemplate[] {
    return this.templates
      .filter(t => t.industry === industry)
      .sort((a, b) => b.likes - a.likes)
      .slice(0, limit);
  }

  getByElement(element: string, limit = 10): ViralTemplate[] {
    return this.templates
      .filter(t => t.elements.includes(element))
      .sort((a, b) => b.likes - a.likes)
      .slice(0, limit);
  }

  getByType(type: TemplateType, limit = 10): ViralTemplate[] {
    return this.templates
      .filter(t => t.type === type)
      .sort((a, b) => b.likes - a.likes)
      .slice(0, limit);
  }

  query(options: {
    industry?: string;
    elements?: string[];
    type?: TemplateType;
    minLikes?: number;
    limit?: number;
  }): ViralTemplate[] {
    const { industry, elements, type, minLikes = 0, limit = 10 } = options;

    let results = this.templates.filter(t => {
      if (industry && t.industry !== industry) return false;
      if (type && t.type !== type) return false;
      if (minLikes && t.likes < minLikes) return false;
      if (elements && elements.length > 0) {
        // 至少匹配一个元素
        if (!elements.some(e => t.elements.includes(e))) return false;
      }
      return true;
    });

    return results
      .sort((a, b) => b.likes - a.likes)
      .slice(0, limit);
  }

  add(template: Omit<ViralTemplate, 'id'>): string {
    const id = `tpl_${this.nextId++}`;
    this.templates.push({ ...template, id });
    return id;
  }

  addBatch(templates: Omit<ViralTemplate, 'id'>[]): string[] {
    return templates.map(t => this.add(t));
  }

  /** 获取所有母本（调试用） */
  getAll(): ViralTemplate[] {
    return [...this.templates];
  }

  /** 统计信息 */
  getStats(): {
    total: number;
    byIndustry: Record<string, number>;
    byType: Record<TemplateType, number>;
    verified: number;
  } {
    const byIndustry: Record<string, number> = {};
    const byType: Record<TemplateType, number> = { column: 0, event: 0, title: 0 };
    let verified = 0;

    for (const t of this.templates) {
      byIndustry[t.industry] = (byIndustry[t.industry] || 0) + 1;
      byType[t.type]++;
      if (t.verified) verified++;
    }

    return {
      total: this.templates.length,
      byIndustry,
      byType,
      verified,
    };
  }
}

/** 全局单例（开发阶段） */
let _repository: InMemoryTemplateRepository | null = null;

export function getTemplateRepository(): InMemoryTemplateRepository {
  if (!_repository) {
    _repository = new InMemoryTemplateRepository();
  }
  return _repository;
}

/**
 * 生成提示词时引用母本的辅助函数
 */
export function formatTemplatesForPrompt(templates: ViralTemplate[]): string {
  if (templates.length === 0) return '';

  const lines = ['【真实爆款参考】以下是同行业的真实爆款案例，仅供参考：\n'];

  for (const t of templates) {
    lines.push(`- 「${t.title}」`);
    lines.push(`  数据：${t.likes}万赞`);
    lines.push(`  元素：${t.elements.join('、')}`);
    lines.push(`  看点：${t.hook}`);
    if (t.opening) {
      lines.push(`  开口：${t.opening}`);
    }
    lines.push('');
  }

  lines.push('⚠️ 参考母本的思路和元素运用方式，不要照搬标题。每条都要结合本号档案的真实素材创作。\n');

  return lines.join('\n');
}

/**
 * 检查生成结果是否照搬母本
 */
export function checkTemplateCopy(generated: string, templates: ViralTemplate[]): {
  copied: boolean;
  matchedTemplate?: ViralTemplate;
  similarity: number;
} {
  for (const t of templates) {
    const similarity = calculateSimilarity(generated, t.title);
    if (similarity > 0.8) {
      return { copied: true, matchedTemplate: t, similarity };
    }
  }
  return { copied: false, similarity: 0 };
}

/** 简单的相似度计算（字符级别） */
function calculateSimilarity(a: string, b: string): number {
  const cleanA = a.replace(/[^\p{L}\p{N}]/gu, '');
  const cleanB = b.replace(/[^\p{L}\p{N}]/gu, '');

  if (cleanA.length === 0 || cleanB.length === 0) return 0;

  let matches = 0;
  const minLen = Math.min(cleanA.length, cleanB.length);

  for (let i = 0; i < minLen; i++) {
    if (cleanA[i] === cleanB[i]) matches++;
  }

  return matches / Math.max(cleanA.length, cleanB.length);
}
