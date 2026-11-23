import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 界面还原阶段 8（2026-11-23）：新手课、使用说明、新手引导按设计稿；门票、登录只换色板和按钮（第七节第 8 条）。
 */
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

describe('学习与说明', () => {
  it('新手课：标题、进度、星星、成就都进横幅；闯关 / 复习目录切换还在', () => {
    const page = read('app/dashboard/course/page.tsx');
    expect(page).toContain('<header className="hero-surface rounded-[22px]');
    expect(page).toMatch(/useCourseStars\(\)/);
    expect(page).toMatch(/badgesFor\(passed, stars\)/);
    expect(page).toContain('{ id: "review", label: "复习目录", icon: BookOpen }');
  });
  it('使用说明：电脑上左目录右正文，目录钉住；手机上照旧一排', () => {
    const page = read('app/dashboard/help/page.tsx');
    expect(page).toContain('lg:grid lg:grid-cols-[220px_minmax(0,1fr)]');
    expect(page).toContain('lg:sticky lg:top-4');
  });
  it('新手引导：开字印章、渐变进度条、下一步的按钮是渐变', () => {
    const c = read('components/onboarding/SetupChecklist.tsx');
    expect(c).toContain('brand-seal mx-auto mb-4');
    expect(c).toContain("? 'btn-brand font-semibold'");
  });
});

describe('站外页只换色板和按钮', () => {
  it('门票页主按钮换成渐变，布局和文案不动', () => {
    const gate = read('app/gate/page.tsx');
    expect(gate).toContain('className="btn-brand h-10 w-full rounded-xl text-[14px] font-semibold disabled:opacity-50"');
    expect(gate).toMatch(/还没有邀请？加客服微信[\s\S]{0,80}SUPPORT_WECHAT/);
  });
});
