// 2026-11-22 三类视频口径统一，阶段 B：本地知识库导出（编导知识大全/_导入Dify，上传 Dify 用的源文件）和代码口径一致。
// 原来知识库写着「人货场三者都要落到画面」（代码 10-29 起是「其中一个」）、SOP 把 50/20/30 写成固定配比、
// 「流量性强转化弱就在结尾加成交理由」（和「大流量不带成交理由」冲突），模型两份都读到。
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { VIRAL_ELEMENTS } from '@/lib/viral-elements';

const KB = path.join(process.cwd(), '编导知识大全', '_导入Dify');
const read = (rel: string) => fs.readFileSync(path.join(KB, rel), 'utf8');
const allDocs = (): { rel: string; text: string }[] => {
  const out: { rel: string; text: string }[] = [];
  for (const lib of fs.readdirSync(KB, { withFileTypes: true })) {
    if (!lib.isDirectory()) continue;
    for (const f of fs.readdirSync(path.join(KB, lib.name))) if (f.endsWith('.md')) out.push({ rel: `${lib.name}/${f}`, text: read(`${lib.name}/${f}`) });
  }
  return out;
};

const STANDARD = '库1_定位与选题/大流量判定标准与推导步骤_20261122.md';
const CARDS = '库1_定位与选题/八大爆款元素落地卡_20261122.md';

describe('知识库和代码口径一致', () => {
  it('扫得到文档（自证非空转）', () => {
    expect(allDocs().length).toBeGreaterThan(100);
  });

  it('没有文档再说人货场「三者都要落到画面」', () => {
    const bad = allDocs().filter((d) => /三者都要落到画面/.test(d.text)).map((d) => d.rel);
    expect(bad).toEqual([]);
  });

  it('没有文档再让流量型「在结尾追加成交理由」', () => {
    const bad = allDocs().filter((d) => /流量性强\s*但?\s*转化性弱[\s\S]{0,20}在结尾追加/.test(d.text)).map((d) => d.rel);
    expect(bad).toEqual([]);
  });

  it('提到 50/20/30 配比的地方都注明按账号阶段定', () => {
    for (const d of allDocs()) {
      if (!/变现\s*50\s*%|\(50\/20\/30\)|变现9条/.test(d.text)) continue;
      expect(d.text, d.rel).toMatch(/账号阶段/);
    }
  });

  it('新增的判定标准：判定顺序、其中一个、入口大众、不带成交理由、按 ## 切段（≥10 节）', () => {
    const t = read(STANDARD);
    expect(t).toContain('其中一个');
    expect(t).toContain('入口要大众');
    expect(t).toContain('不带成交理由');
    expect(t).toContain('改结尾，不改归类');
    expect((t.match(/^## /gm) ?? []).length).toBeGreaterThanOrEqual(10);
  });

  it('落地卡：八个元素各一节，名字和 lib/viral-elements 一字不差，按 ## 切段', () => {
    const t = read(CARDS);
    for (const e of VIRAL_ELEMENTS) expect(t, e.name).toContain(`## 爆款元素落地卡｜${e.name}`);
    expect((t.match(/^## /gm) ?? []).length).toBeGreaterThanOrEqual(10);
  });

  it('荷尔蒙的适用行业和代码一致', () => {
    const only = VIRAL_ELEMENTS.find((e) => e.name === '荷尔蒙')?.only ?? [];
    const t = read(CARDS);
    for (const k of only) expect(t, k).toContain(k);
  });

  it('内容方向全集不再用单一行业的示例，采访和两地对比标明只在用户选了才用', () => {
    const t = read('库1_定位与选题/短视频三类目的内容方向全集_20261009.md');
    expect(t).not.toMatch(/烧烤|串串|羊肉串/);
    expect(t).toContain('不许照抄');
    expect(t).toMatch(/街头采访、地域差异、整蛊反转[^\n]*只在用户/);
  });
});
