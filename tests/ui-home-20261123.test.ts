import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 界面还原阶段 3（2026-11-23）：首页按方案一设计稿重排。
 * 产品方拍板第七节第 1 条：首屏三件事并进数据卡、对话框改指令条、待录数据并进「要你处理」、其余收进「全部板块与工具」。
 */
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');
const home = read('app/dashboard/page.tsx');

describe('首页从上到下：横幅 → 指令条 → 数据区 → 时间线 → 全部板块与工具', () => {
  it('顺序', () => {
    const order = ['<HomeHero', '<HomeChatBox />', '<QuickStart', '<PlanThisWeek', '全部板块与工具', '<AgentRecruitBanner />'].map((s) => home.indexOf(s));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('引导卡、偏好、今日看板、学习与计划、开始创作、更多工具、额度都收进了折叠区', () => {
    const fold = home.indexOf('全部板块与工具');
    for (const s of ['<GuideCard />', '<PreferenceNews />', '<LearningCard />', '<TodayBoard />', '<CourseCard', '<LibraryCard />', 'MAIN_FLOW.map', 'MORE_TOOLS.map', '<CountPackRow']) {
      expect(home.indexOf(s), s).toBeGreaterThan(fold);
    }
  });

  it('待录数据不再单独一块，并进了「要你处理」', () => {
    expect(home).not.toContain('<PendingMetrics');
    expect(read('components/shell/todos.ts')).toContain('还没录数据');
  });
});

describe('数据区：四张数据卡 + 要你处理 + 上周数据', () => {
  const qs = read('components/dashboard/QuickStart.tsx');
  it('四张数据卡，顺序照设计稿：本周发布 → 下一步 → 本月已用 → 素材库', () => {
    expect(qs.match(/<StatCard\b/g)).toHaveLength(4);
    const order = ['title="本周发布"', 'title="接着上次 · 下一步"', 'title="本月已用"', 'title="素材库"'].map((s) => qs.indexOf(s));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it('首屏三件事的三个入口都还在', () => {
    for (const t of ['接着上次', '今天拍什么', '导入文案审稿']) expect(qs).toContain(t);
    expect(qs).toContain('/dashboard/review');
  });
  it('要你处理和上周数据', () => {
    expect(qs).toContain('<TodoCard');
    expect(qs).toContain('buildTodos(shell, steps)');
    expect(qs).toContain('<LastWeekCard />');
    // 没录的数据写「未录」，不当 0
    expect(qs).toContain('未录');
  });
});

describe('首页对话框：一行指令条，点进去才展开工具', () => {
  const box = read('components/dashboard/HomeChatBox.tsx');
  it('收起时一行，展开时两行；附件、联网、深度研究只在展开时出现', () => {
    expect(box).toMatch(/const expanded = focused \|\| text\.trim\(\)\.length > 0 \|\| files\.length > 0 \|\| research;/);
    expect(box).toMatch(/rows=\{expanded \? 2 : 1\}/);
    expect(box).toMatch(/\{expanded && \(\s*<div[^>]*>\s*\{modes\.length/);
  });
});

describe('「本月每天用了几次」接口：只读、只看自己的', () => {
  const src = read('app/api/usage/daily/route.ts');
  it('和「本月已用」同一个口径（usage_events，表没建退回生成记录）', () => {
    expect(src).toContain("read('usage_events')");
    expect(src).toContain("read('script_history')");
    expect(src).toMatch(/\.eq\('user_id', guard\.userId!\)/);
    expect(src).toContain('monthStartShanghai()');
  });
  it('只有 GET，只取时间列', () => {
    expect(src).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
    expect(src).not.toMatch(/\.(insert|update|upsert|delete)\(/);
    expect(src).toMatch(/\.select\('created_at'\)/);
  });
});

describe('横幅', () => {
  const hero = read('components/dashboard/HomeHero.tsx');
  it('三个大数字是真实的数，不做假倒计时', () => {
    for (const t of ['本周要发', '待拍摄', '在做']) expect(hero).toContain(t);
    // 倒计时要靠定时器每秒刷新；横幅里不该有
    expect(hero).not.toMatch(/setInterval|setTimeout/);
  });
  it('切换档案按钮在横幅里用半透明白，不用浅底玻璃卡（横幅强制白字，浅底会白字白底看不见）', () => {
    expect(home).toContain('<ProfileQuickSwitch loading={loading} hasProfile={!!profile} onHero />');
    expect(read('components/dashboard/ProfileQuickSwitch.tsx')).toMatch(/onHero\s*\?\s*"hero-glass /);
  });
  it('横幅不整块裁切（档案多了下拉会被切掉），只在手机样机那一列裁', () => {
    expect(hero).toMatch(/<section className="hero-surface[^"]*!overflow-visible/);
    expect(hero).toMatch(/<div className="relative -my-6 -mr-\[30px\] hidden w-\[470px\] shrink-0 overflow-hidden/);
  });
  it('手机里的提词取作品最新的口播正文；取不到退回环节列表', () => {
    expect(hero).toContain('buildProductionPack(w)');
    expect(hero).toContain('speechLines(pack.spoken');
    expect(hero).toMatch(/info && info\.lines\.length > 0 \?/);
  });
});
