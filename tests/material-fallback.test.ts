/**
 * 素材兜底测试
 */

import { describe, it, expect } from 'vitest';
import {
  determineFallbackLevel,
  getFallbackHint,
  adjustGenerationStrategy,
  buildKnowledgeFallbackPrompt,
  KNOWLEDGE_FALLBACK_TEMPLATES,
  type MaterialStats,
} from '../lib/material-fallback';

describe('determineFallbackLevel', () => {
  it('充足素材应返回 full', () => {
    const stats: MaterialStats = {
      people: { '出镜人': 5, '员工': 3, '顾客': 4 },
      goods: 8,
      places: 5,
      moments: 10,
      total: 35,
    };

    expect(determineFallbackLevel(stats)).toBe('full');
  });

  it('部分素材应返回 partial', () => {
    const stats: MaterialStats = {
      people: { '出镜人': 2, '员工': 1 },
      goods: 3,
      places: 2,
      moments: 6,
      total: 14,
    };

    expect(determineFallbackLevel(stats)).toBe('partial');
  });

  it('最少素材应返回 minimal', () => {
    const stats: MaterialStats = {
      people: { '出镜人': 1 },
      goods: 1,
      places: 1,
      moments: 2,
      total: 5,
    };

    expect(determineFallbackLevel(stats)).toBe('minimal');
  });

  it('空素材应返回 minimal', () => {
    const stats: MaterialStats = {
      people: {},
      goods: 0,
      places: 0,
      moments: 0,
      total: 0,
    };

    expect(determineFallbackLevel(stats)).toBe('minimal');
  });
});

describe('getFallbackHint', () => {
  it('full 级别不应有建议', () => {
    const stats: MaterialStats = {
      people: { '出镜人': 10 },
      goods: 10,
      places: 10,
      moments: 10,
      total: 40,
    };

    const hint = getFallbackHint('full', stats);

    expect(hint.level).toBe('full');
    expect(hint.suggestions).toHaveLength(0);
  });

  it('partial 级别应指出缺口', () => {
    const stats: MaterialStats = {
      people: { '出镜人': 2 },
      goods: 10,
      places: 1,
      moments: 2,
      total: 15,
    };

    const hint = getFallbackHint('partial', stats);

    expect(hint.level).toBe('partial');
    expect(hint.suggestions.length).toBeGreaterThan(0);
    expect(hint.suggestions.some(s => s.includes('人物'))).toBe(true);
    expect(hint.suggestions.some(s => s.includes('场景'))).toBe(true);
  });

  it('minimal 级别应给出详细建议', () => {
    const stats: MaterialStats = {
      people: {},
      goods: 0,
      places: 0,
      moments: 0,
      total: 0,
    };

    const hint = getFallbackHint('minimal', stats);

    expect(hint.level).toBe('minimal');
    expect(hint.suggestions.length).toBeGreaterThan(4);
  });
});

describe('adjustGenerationStrategy', () => {
  it('full 级别应启用事卡为主', () => {
    const strategy = adjustGenerationStrategy('full');

    expect(strategy.enableEventCards).toBe(true);
    expect(strategy.enableKnowledgeFallback).toBe(false);
    expect(strategy.eventCardRatio).toBeGreaterThan(0.5);
  });

  it('partial 级别应事卡和追问并重', () => {
    const strategy = adjustGenerationStrategy('partial');

    expect(strategy.enableEventCards).toBe(true);
    expect(strategy.enableQuestionCards).toBe(true);
    expect(strategy.enableKnowledgeFallback).toBe(true);
  });

  it('minimal 级别应只用追问和知识型', () => {
    const strategy = adjustGenerationStrategy('minimal');

    expect(strategy.enableEventCards).toBe(false);
    expect(strategy.enableQuestionCards).toBe(true);
    expect(strategy.enableKnowledgeFallback).toBe(true);
    expect(strategy.knowledgeTemplates.length).toBeGreaterThan(0);
  });

  it('比例之和应该合理', () => {
    for (const level of ['full', 'partial', 'minimal'] as const) {
      const strategy = adjustGenerationStrategy(level);
      const sum = strategy.eventCardRatio + strategy.questionCardRatio;

      // 比例之和应该 ≤ 1（剩余的是知识型）
      expect(sum).toBeLessThanOrEqual(1);
    }
  });
});

describe('KNOWLEDGE_FALLBACK_TEMPLATES', () => {
  it('应该有3种知识型模板', () => {
    expect(KNOWLEDGE_FALLBACK_TEMPLATES).toHaveLength(3);
  });

  it('所有模板都应有必需字段', () => {
    for (const template of KNOWLEDGE_FALLBACK_TEMPLATES) {
      expect(template.type).toBeTruthy();
      expect(template.name).toBeTruthy();
      expect(template.purpose).toBeTruthy();
      expect(template.structure).toBeTruthy();
      expect(template.examples.length).toBeGreaterThan(0);
      expect(template.requirements.length).toBeGreaterThan(0);
    }
  });

  it('所有模板都应该是变现型', () => {
    for (const template of KNOWLEDGE_FALLBACK_TEMPLATES) {
      expect(template.purpose).toBe('变现型');
    }
  });
});

describe('buildKnowledgeFallbackPrompt', () => {
  it('应该生成非空提示词', () => {
    const prompt = buildKnowledgeFallbackPrompt('餐饮');

    expect(prompt.length).toBeGreaterThan(100);
    expect(prompt).toContain('知识型保底内容');
  });

  it('应该包含所有模板', () => {
    const prompt = buildKnowledgeFallbackPrompt('餐饮');

    for (const template of KNOWLEDGE_FALLBACK_TEMPLATES) {
      expect(prompt).toContain(template.name);
    }
  });
});
