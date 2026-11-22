import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_PALETTE, PALETTES } from '@/components/theme/palettes';

/*
 * 默认配色（2026-10-16 改为墨蓝；2026-11-22 界面整改选定方案一后，产品方定改回紫霞）。
 * 首屏脚本和 DEFAULT_PALETTE 必须一致，否则刷新时会先闪一下另一种颜色。
 * 紫霞是 globals.css 的基准色，靠「不设 data-palette」生效，所以兜底分支不能写死别的配色。
 */
const layout = fs.readFileSync(path.join(process.cwd(), 'app', 'layout.tsx'), 'utf8');

describe('默认配色', () => {
  it('默认是紫霞（方案一「紫幕舞台」）', () => {
    expect(DEFAULT_PALETTE).toBe('default');
    expect(PALETTES.find((p) => p.id === DEFAULT_PALETTE)?.name).toBe('紫霞');
  });

  it('首屏脚本的回退值和异常兜底都是同一个默认配色', () => {
    expect(layout).toContain(`localStorage.getItem('xiaosong-palette') || '${DEFAULT_PALETTE}'`);
    // 兜底分支只加深色、不设 data-palette，结果就是紫霞
    expect(layout).not.toMatch(/catch \(e\) \{[^}]*data-palette/);
    expect(layout).not.toContain("|| 'graphite'");
    expect(layout).not.toContain("|| 'midnight'");
  });
});
