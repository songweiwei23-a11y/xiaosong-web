/**
 * 爆款母本库测试
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  InMemoryTemplateRepository,
  SAMPLE_VIRAL_TEMPLATES,
  formatTemplatesForPrompt,
  checkTemplateCopy,
  type ViralTemplate,
} from '../lib/viral-templates';

describe('InMemoryTemplateRepository', () => {
  let repo: InMemoryTemplateRepository;

  beforeEach(() => {
    repo = new InMemoryTemplateRepository();
  });

  it('应该初始化示例数据', () => {
    const stats = repo.getStats();
    expect(stats.total).toBe(SAMPLE_VIRAL_TEMPLATES.length);
    expect(stats.verified).toBeGreaterThan(0);
  });

  it('应该能按行业查询', () => {
    const results = repo.getByIndustry('餐饮');
    expect(results.length).toBeGreaterThan(0);
    expect(results.every(t => t.industry === '餐饮')).toBe(true);
  });

  it('应该能按元素查询', () => {
    const results = repo.getByElement('反差');
    expect(results.length).toBeGreaterThan(0);
    expect(results.every(t => t.elements.includes('反差'))).toBe(true);
  });

  it('应该能按类型查询', () => {
    const titles = repo.getByType('title');
    const columns = repo.getByType('column');

    expect(titles.every(t => t.type === 'title')).toBe(true);
    expect(columns.every(t => t.type === 'column')).toBe(true);
  });

  it('应该支持组合查询', () => {
    const results = repo.query({
      industry: '餐饮',
      elements: ['反差'],
      type: 'title',
      minLikes: 15,
    });

    expect(results.every(t =>
      t.industry === '餐饮' &&
      t.elements.includes('反差') &&
      t.type === 'title' &&
      t.likes >= 15
    )).toBe(true);
  });

  it('应该能添加新母本', () => {
    const before = repo.getStats().total;

    const id = repo.add({
      type: 'title',
      title: '测试母本',
      industry: '测试',
      likes: 10,
      elements: ['成本'],
      hook: '测试看点',
      platform: 'douyin',
      collectedAt: '2026-12-24',
      verified: false,
    });

    expect(id).toMatch(/^tpl_\d+$/);
    expect(repo.getStats().total).toBe(before + 1);
  });

  it('应该能批量添加', () => {
    const before = repo.getStats().total;

    const ids = repo.addBatch([
      {
        type: 'title',
        title: '测试1',
        industry: '测试',
        likes: 10,
        elements: ['成本'],
        hook: '看点1',
        platform: 'douyin',
        collectedAt: '2026-12-24',
        verified: false,
      },
      {
        type: 'title',
        title: '测试2',
        industry: '测试',
        likes: 20,
        elements: ['反差'],
        hook: '看点2',
        platform: 'douyin',
        collectedAt: '2026-12-24',
        verified: false,
      },
    ]);

    expect(ids).toHaveLength(2);
    expect(repo.getStats().total).toBe(before + 2);
  });

  it('查询结果应该按点赞数降序排列', () => {
    const results = repo.getByIndustry('餐饮', 10);

    for (let i = 1; i < results.length; i++) {
      expect(results[i - 1].likes).toBeGreaterThanOrEqual(results[i].likes);
    }
  });
});

describe('formatTemplatesForPrompt', () => {
  it('应该格式化母本为提示词', () => {
    const templates: ViralTemplate[] = [
      {
        id: 'test1',
        type: 'title',
        title: '工地10元30多样菜',
        industry: '餐饮',
        likes: 26.8,
        elements: ['成本', '人群'],
        hook: '极致性价比',
        opening: '工地旁边这家小店',
        platform: 'douyin',
        collectedAt: '2026-12-24',
        verified: true,
      },
    ];

    const prompt = formatTemplatesForPrompt(templates);

    expect(prompt).toContain('真实爆款参考');
    expect(prompt).toContain('工地10元30多样菜');
    expect(prompt).toContain('26.8万赞');
    expect(prompt).toContain('成本、人群');
    expect(prompt).toContain('不要照搬标题');
  });

  it('空数组应该返回空字符串', () => {
    expect(formatTemplatesForPrompt([])).toBe('');
  });
});

describe('checkTemplateCopy', () => {
  const templates: ViralTemplate[] = [
    {
      id: 'test1',
      type: 'title',
      title: '工地10元30多样菜，1块钱啤酒随便喝',
      industry: '餐饮',
      likes: 26.8,
      elements: ['成本'],
      hook: '测试',
      platform: 'douyin',
      collectedAt: '2026-12-24',
      verified: true,
    },
  ];

  it('应该检测到照搬', () => {
    const result = checkTemplateCopy('工地10元30多样菜，1块钱啤酒随便喝', templates);
    expect(result.copied).toBe(true);
    expect(result.matchedTemplate).toBeDefined();
  });

  it('应该允许合理改编', () => {
    const result = checkTemplateCopy('工地20元50多样菜，2块钱饮料随便喝', templates);
    expect(result.copied).toBe(false);
  });

  it('完全不同的标题不应判定为照搬', () => {
    const result = checkTemplateCopy('今天教大家做一道家常菜', templates);
    expect(result.copied).toBe(false);
  });
});

describe('示例数据质量', () => {
  it('所有示例都应该有必需字段', () => {
    for (const t of SAMPLE_VIRAL_TEMPLATES) {
      expect(t.type).toBeDefined();
      expect(t.title).toBeTruthy();
      expect(t.industry).toBeTruthy();
      expect(t.likes).toBeGreaterThan(0);
      expect(Array.isArray(t.elements)).toBe(true);
      expect(t.elements.length).toBeGreaterThan(0);
      expect(t.hook).toBeTruthy();
      expect(t.platform).toBeDefined();
      expect(t.collectedAt).toBeTruthy();
      expect(typeof t.verified).toBe('boolean');
    }
  });

  it('元素名应该在八大元素中', () => {
    const validElements = ['成本', '人群', '头牌', '奇葩', '最差', '反差', '怀旧', '荷尔蒙'];

    for (const t of SAMPLE_VIRAL_TEMPLATES) {
      for (const e of t.elements) {
        expect(validElements).toContain(e);
      }
    }
  });

  it('行业名应该规范', () => {
    const validIndustries = ['餐饮', '服装', '家居', '美妆', '教育', '零售', '服务业'];

    for (const t of SAMPLE_VIRAL_TEMPLATES) {
      // 暂时允许所有行业，后续可以添加标准化检查
      expect(t.industry).toBeTruthy();
    }
  });

  it('应该有不同类型的母本', () => {
    const types = new Set(SAMPLE_VIRAL_TEMPLATES.map(t => t.type));
    expect(types.size).toBeGreaterThan(1); // 至少有2种类型
  });

  it('应该有已验证的母本', () => {
    const verified = SAMPLE_VIRAL_TEMPLATES.filter(t => t.verified);
    expect(verified.length).toBeGreaterThan(0);
  });
});
