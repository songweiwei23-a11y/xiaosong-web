/**
 * 防重复机制测试
 */

import { describe, it, expect } from 'vitest';
import {
  checkDuplication,
  calculateMaterialUsage,
  rotateTemplates,
  type ContentMemoryItem,
} from '../lib/content-deduplication';

describe('checkDuplication', () => {
  const baseHistory: ContentMemoryItem[] = [
    {
      id: '1',
      type: 'topic',
      content: '客人点了菜单上没有的38块串串拼盘',
      elements: ['反差', '人群'],
      hook: '点了却没有',
      materials: { people: ['客人'], goods: ['串串', '拼盘'], places: ['摊位'] },
      createdAt: '2024-12-20T10:00:00Z',
      userId: 'user1',
    },
    {
      id: '2',
      type: 'topic',
      content: '工地10元30样菜',
      elements: ['成本', '人群'],
      hook: '极致性价比',
      materials: { people: ['工人'], goods: ['快餐'], places: ['工地旁'] },
      createdAt: '2024-12-21T10:00:00Z',
      userId: 'user1',
    },
  ];

  it('应该检测到高度相似的内容', () => {
    const newItem = {
      type: 'topic' as const,
      content: '客人要了个我们菜单上没有的拼盘',
      elements: ['反差', '人群'],
      hook: '要了却没有',
    };

    const result = checkDuplication(newItem, baseHistory);

    expect(result.isDuplicate).toBe(true);
    expect(result.score).toBeGreaterThan(60);
    expect(result.matchedItems.length).toBeGreaterThan(0);
    expect(result.suggestion).toBeTruthy();
  });

  it('应该允许不同的内容', () => {
    const newItem = {
      type: 'topic' as const,
      content: '今天教大家做一道家常菜',
      elements: ['懒人学习'],
      hook: '简单易学',
    };

    const result = checkDuplication(newItem, baseHistory);

    expect(result.isDuplicate).toBe(false);
    expect(result.score).toBeLessThan(50);
  });

  it('应该检测元素组合相同', () => {
    const newItem = {
      type: 'topic' as const,
      content: '路边摊老板被客人难住了',
      elements: ['反差', '人群'], // 和历史记录1相同
      hook: '被难住',
    };

    const result = checkDuplication(newItem, baseHistory);

    expect(result.isDuplicate).toBe(true);
    expect(result.matchedItems[0].reason).toContain('元素组合相同');
  });

  it('应该检测素材重复', () => {
    const newItem = {
      type: 'topic' as const,
      content: '另一个关于串串拼盘的故事',
      elements: ['反差'],
      materials: { people: ['客人'], goods: ['串串', '拼盘'], places: ['摊位'] },
    };

    const result = checkDuplication(newItem, baseHistory);

    expect(result.isDuplicate).toBe(true);
  });

  it('应该只检查同类型内容', () => {
    const newItem = {
      type: 'script' as const, // 不同类型
      content: '客人点了菜单上没有的38块串串拼盘',
      elements: ['反差', '人群'],
    };

    const result = checkDuplication(newItem, baseHistory, { sameTypeOnly: true });

    expect(result.isDuplicate).toBe(false); // 因为类型不同
  });

  it('应该支持自定义阈值', () => {
    const newItem = {
      type: 'topic' as const,
      content: '客人点了个我们没有的东西',
      elements: ['反差'],
    };

    // 高阈值
    const strictResult = checkDuplication(newItem, baseHistory, { threshold: 0.9 });
    expect(strictResult.isDuplicate).toBe(false);

    // 低阈值
    const looseResult = checkDuplication(newItem, baseHistory, { threshold: 0.5 });
    expect(looseResult.isDuplicate).toBe(true);
  });
});

describe('calculateMaterialUsage', () => {
  const history: ContentMemoryItem[] = [
    {
      id: '1',
      type: 'topic',
      content: '测试1',
      elements: [],
      materials: { people: ['老板'], goods: ['串串'], places: ['摊位'] },
      createdAt: '2024-12-20T10:00:00Z',
      userId: 'user1',
    },
    {
      id: '2',
      type: 'topic',
      content: '测试2',
      elements: [],
      materials: { people: ['老板'], goods: ['串串', '啤酒'], places: ['摊位'] },
      createdAt: '2024-12-21T10:00:00Z',
      userId: 'user1',
    },
    {
      id: '3',
      type: 'topic',
      content: '测试3',
      elements: [],
      materials: { people: ['客人'], goods: ['啤酒'], places: ['后厨'] },
      createdAt: '2024-12-22T10:00:00Z',
      userId: 'user1',
    },
  ];

  it('应该统计素材使用频率', () => {
    const stats = calculateMaterialUsage(history);

    expect(stats.people.length).toBeGreaterThan(0);
    expect(stats.goods.length).toBeGreaterThan(0);
    expect(stats.places.length).toBeGreaterThan(0);
  });

  it('应该按使用次数升序排列（少用的在前）', () => {
    const stats = calculateMaterialUsage(history);

    // 老板用了2次，客人用了1次，所以客人应该在前面
    const peopleNames = stats.people.map(p => p.name);
    const bossIndex = peopleNames.indexOf('老板');
    const customerIndex = peopleNames.indexOf('客人');

    expect(customerIndex).toBeLessThan(bossIndex);
  });

  it('应该记录最后使用时间', () => {
    const stats = calculateMaterialUsage(history);

    for (const stat of stats.people) {
      expect(stat.lastUsed).toBeTruthy();
      expect(new Date(stat.lastUsed).getTime()).toBeGreaterThan(0);
    }
  });

  it('应该统计正确的使用次数', () => {
    const stats = calculateMaterialUsage(history);

    // 串串用了2次
    const chuanchuan = stats.goods.find(g => g.name === '串串');
    expect(chuanchuan?.count).toBe(2);

    // 啤酒用了2次
    const beer = stats.goods.find(g => g.name === '啤酒');
    expect(beer?.count).toBe(2);
  });
});

describe('rotateTemplates', () => {
  const templates = Array.from({ length: 50 }, (_, i) => ({
    id: `tpl_${i + 1}`,
    title: `模板${i + 1}`,
    likes: 50 - i,
  }));

  it('应该从前N条中选择', () => {
    const selected = rotateTemplates(templates, { topN: 10, limit: 5 });

    expect(selected.length).toBe(5);

    // 所有选中的应该在前10条中
    for (const item of selected) {
      const index = templates.findIndex(t => t.id === item.id);
      expect(index).toBeLessThan(10);
    }
  });

  it('应该排除已使用的', () => {
    const usedIds = ['tpl_1', 'tpl_2', 'tpl_3'];
    const selected = rotateTemplates(templates, {
      topN: 10,
      limit: 5,
      usedIds,
    });

    // 选中的不应该包含已使用的
    for (const item of selected) {
      expect(usedIds).not.toContain(item.id);
    }
  });

  it('应该支持可复现的随机（种子）', () => {
    const seed = 'test-seed-123';

    const result1 = rotateTemplates(templates, { topN: 20, limit: 5, seed });
    const result2 = rotateTemplates(templates, { topN: 20, limit: 5, seed });

    // 相同种子应该得到相同结果
    expect(result1.map(r => r.id)).toEqual(result2.map(r => r.id));
  });

  it('不同种子应该得到不同结果', () => {
    const result1 = rotateTemplates(templates, { topN: 20, limit: 5, seed: 'seed1' });
    const result2 = rotateTemplates(templates, { topN: 20, limit: 5, seed: 'seed2' });

    // 不同种子应该得到不同结果（概率上）
    const ids1 = result1.map(r => r.id).join(',');
    const ids2 = result2.map(r => r.id).join(',');

    expect(ids1).not.toBe(ids2);
  });

  it('当未使用的不够时应该补充已使用的', () => {
    const usedIds = templates.slice(0, 25).map(t => t.id); // 前25条都用过了

    const selected = rotateTemplates(templates, {
      topN: 30,
      limit: 10,
      usedIds,
    });

    expect(selected.length).toBe(10);
  });
});
