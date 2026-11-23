import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 界面还原阶段 7（2026-11-23）：列表 / 报告 / 账户页按设计稿 PageWorks、PageLibrary、PageReport、PageMembership 换样子。
 */
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

describe('创作进度', () => {
  const card = read('components/works/WorkCard.tsx');
  it('作品行：缩略块按落地状态换色，标题旁状态签', () => {
    expect(card).toContain('const STATUS_THUMB: Record<ShootStatus,');
    expect(card).toContain('{status === "none" ? (w.is_done ? "内容做完" : "写作中") : STATUS_THUMB[status].label}');
  });
  it('环节排成分段进度条，每一段仍能点开（做过的看，没做的去做）', () => {
    expect(card).toContain('workStageUrl(w.id, s.name)');
    expect(card).toContain('bg-gradient-to-r from-violet-600 to-pink-400');
  });
  it('搜标题只在已读出的这一页里筛；没搜到时不说「还没有作品」', () => {
    const page = read('app/dashboard/works/page.tsx');
    expect(page).toContain('const shown = (works ?? []).filter((w) => !query.trim() || w.title.includes(query.trim()));');
    expect(page).toContain('这一页没有标题里带「${query.trim()}」的作品');
  });
});

describe('月报', () => {
  const page = read('app/dashboard/report/page.tsx');
  it('环比用上个月同一套口径算；没录的不比', () => {
    expect(page).toContain('const prev = works ? buildMonthlyReport(works, monthBefore(month)) : null;');
    expect(page).toContain('prev && report.totalViews !== null && prev.totalViews !== null');
  });
  it('每条播放：没录的画虚线框，不当 0', () => {
    expect(page).toContain('views: typeof w.metrics?.views === "number" ? w.metrics.views : null');
    expect(page).toContain('border border-dashed border-border');
  });
  it('下个月计划和口径说明都还在；打印照旧', () => {
    expect(page).toContain('下个月计划');
    expect(page).toContain('报告里写的是「未录」，不是 0');
    expect(page).toMatch(/@media print \{ aside/);
  });
});

describe('横幅', () => {
  it('档案、对标、账户、代理、生成历史换成页头横幅；生成历史留着「返回工作台」', () => {
    for (const f of ['app/dashboard/profiles/page.tsx', 'app/dashboard/benchmark/page.tsx', 'app/dashboard/account/page.tsx', 'app/dashboard/agent/page.tsx', 'app/history/page.tsx']) {
      expect(read(f), f).toContain('<PageHeader');
    }
    expect(read('app/history/page.tsx')).toContain('返回工作台');
  });
  it('横幅里的白底按钮配深紫字（不然白字白底看不见）', () => {
    expect(read('app/globals.css')).toMatch(/\.hero-surface \.hero-action :is\(a, button\)\.hero-btn \{\s*color: hsl\(var\(--hero-ink\)\);/);
  });
});

describe('会员中心、素材库', () => {
  it('推荐套餐整张横幅渐变、白色按钮；价格和按钮逻辑不动', () => {
    const page = read('app/dashboard/membership/page.tsx');
    expect(page).toContain('plan.popular ? "hero-surface text-white lg:-translate-y-2" : "glass-panel hover:border-primary/30"');
    expect(page).toContain('onClick={() => handleUpgrade(plan.id)}');
  });
  it('素材库三列瀑布流', () => {
    expect(read('app/dashboard/library/page.tsx')).toContain('sm:columns-2 xl:columns-3 [&>li]:mb-3 [&>li]:break-inside-avoid');
  });
});
