import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { TONE_TILE, STATUS_TAG } from '@/components/kit/tone';

/**
 * 界面还原计划阶段 1（2026-11-23）：方案一「紫幕舞台」的设计规范和组件库。
 * 规格见 docs/界面还原计划_方案一紫幕舞台_20261123.md 第三节。
 */
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(path.join(process.cwd(), dir), { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) out.push(...listFiles(p));
    else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

describe('图标小方块只有 5 种颜色', () => {
  it('紫、琥珀、玫红、天蓝、翠绿，每种都有深色写法', () => {
    expect(Object.keys(TONE_TILE).sort()).toEqual(['amber', 'emerald', 'rose', 'sky', 'violet']);
    for (const [tone, cls] of Object.entries(TONE_TILE)) {
      expect(cls, tone).toMatch(/\bdark:bg-/);
      expect(cls, tone).toMatch(/\bdark:text-/);
    }
  });

  it('状态标签 5 种：完成、提醒、要发、中性、主色', () => {
    expect(Object.keys(STATUS_TAG).sort()).toEqual(['danger', 'neutral', 'ok', 'primary', 'warn']);
  });
});

describe('组件库齐全', () => {
  const index = read('components/kit/index.ts');
  const all = ['primitives', 'blocks', 'form', 'results', 'states'].map((f) => read(`components/kit/${f}.tsx`)).join('\n');

  it('index 把各文件都导出了', () => {
    for (const f of ['tone', 'primitives', 'blocks', 'form', 'results', 'states']) {
      expect(index).toContain(`export * from "./${f}"`);
    }
  });

  it('计划 3.3 列的组件都在', () => {
    const names = [
      'Card', 'CardHeader', 'IconTile', 'Tag', 'Chip', 'Segmented', 'Meter', 'Segments', 'StepDots', 'Sparkline', 'CheckBox', 'Button',
      'StatCard', 'TodoList', 'TodoCard', 'WeekTimeline',
      'FormCard', 'FormSection', 'CarriedCard', 'GenerateFooter',
      'ResultToolbar', 'PickCard', 'DocCard', 'DimensionCard', 'WorkRow', 'MaterialCard', 'PlanCard',
      'EmptyPanel', 'GeneratingPanel', 'FailedPanel',
    ];
    const missing = names.filter((n) => !new RegExp(`export function ${n}\\b`).test(all));
    expect(missing).toEqual([]);
  });
});

describe('色板与文档卡', () => {
  const css = read('app/globals.css');

  it('紫霞深色的卡片不透明度照设计稿是 0.72', () => {
    const dark = css.slice(css.indexOf('.dark {'), css.indexOf('}', css.indexOf('.dark {')));
    expect(dark).toMatch(/--glass-opacity:\s*0\.72;/);
  });

  it('文档卡的小节编号用 CSS 计数器，不改 Markdown 原文', () => {
    expect(css).toMatch(/\.kw-doc\s*\{[^}]*counter-reset:\s*kwsec/);
    expect(css).toMatch(/content:\s*counter\(kwsec\)/);
  });
});

describe('组件陈列页只在本地', () => {
  it('正式环境直接 404', () => {
    const page = read('app/kit.dev/page.tsx');
    expect(page).toMatch(/process\.env\.NODE_ENV === "production"\) notFound\(\)/);
  });
});

describe('颜色透明度只用 Tailwind 生成得出来的刻度', () => {
  /*
   * 2026-11-23 查出：代码里 50 处 `bg-primary/12` 这类写法从来没生效——Tailwind 默认刻度里没有 12，
   * 类名不生成，背景一直是透明的（侧边栏选中项、图标小方块都受影响）。现在 12 加进了配置。
   * 以后谁写了刻度外的数（比如 /18），这里报出来，要么换成刻度内的，要么加进 tailwind.config.js。
   */
  it('全站扫描：xxx/数字 的数字都在刻度里', () => {
    const config = read('tailwind.config.js');
    const extra = [...(config.match(/opacity:\s*\{([^}]*)\}/)?.[1] ?? '').matchAll(/(\d+)\s*:/g)].map((m) => m[1]);
    const allowed = new Set(['0', '5', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55', '60', '65', '70', '75', '80', '85', '90', '95', '100', ...extra]);
    expect(allowed.has('12')).toBe(true); // 自证读到了配置里的扩展刻度
    const re = /(?<![\w-])(?:[a-z]+:)*(?:bg|text|border|ring|from|to|via|fill|stroke|shadow|outline|divide|placeholder|decoration|accent|caret)-[a-z]+(?:-\d{2,3})?\/(\d+)(?![\w.\]])/g;
    expect([...'x bg-primary/18 y'.matchAll(re)].map((m) => m[1])).toEqual(['18']); // 自证抓得到
    const files = [...listFiles('app'), ...listFiles('components')];
    expect(files.length).toBeGreaterThan(100);
    const bad: string[] = [];
    for (const f of files) {
      read(f).split('\n').forEach((line, i) => {
        for (const m of line.matchAll(re)) if (!allowed.has(m[1])) bad.push(`${f}:${i + 1} ${m[0]}`);
      });
    }
    expect(bad).toEqual([]);
  });
});

describe('主色底不配白字（深色下主色是浅紫，白字看不清）', () => {
  it('全站扫描：同一个类名串里不能既有 bg-primary 又有 text-white', () => {
    const files = [...listFiles('app'), ...listFiles('components')];
    expect(files.length).toBeGreaterThan(100); // 自证不是空转
    const hit = (line: string) =>
      [...line.matchAll(/(?:className|class)=["'`{]([^"'`]*)/g)].some(
        (m) => /(?<![\w/-])bg-primary(?![\w/-])/.test(m[1]) && /(?<![\w:/-])text-white(?![\w/-])/.test(m[1]),
      );
    // 自证规则抓得到：坏写法能命中，带透明度、带 hover 的不误伤
    expect(hit('<span className="rounded bg-primary px-2 text-white">')).toBe(true);
    expect(hit('<span className="bg-primary/12 text-white">')).toBe(false);
    expect(hit('<span className="bg-primary hover:text-white">')).toBe(false);
    const bad: string[] = [];
    for (const f of files) {
      read(f).split('\n').forEach((line, i) => { if (hit(line)) bad.push(`${f}:${i + 1}`); });
    }
    expect(bad).toEqual([]);
  });
});
