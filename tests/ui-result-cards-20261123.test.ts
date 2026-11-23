import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { bulletFields, parseDirectionCards, parseShotTable, parseTitleCards } from '@/lib/result-cards';

/**
 * 界面还原阶段 4（2026-11-23）：标题、方向、分镜的结果卡。
 * 拆得出来才用卡片，拆不出来返回 null（页面照旧文档卡）；卡片以外的段落不丢。
 */
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

const TITLE = `### 1. 凌晨四点的毛衣车间，便宜是从这里省出来的
- **字数**：20 字
- **用的钩子**：反差卡（第 3 张）
- **赌的动机**：好奇，想知道便宜到底省在哪

### 2. 199 的毛衣要过 7 道手
- **字数**：12 字
- **用的钩子**：数字卡

### 🎯 投放建议
- **首选**：2，看完播率
- **封面配合**：便宜从这里省`;

const DIRECTION = `开头一段。

### 方向1：一道工序一条
- **目的**：涨粉
- **核心思路**：开头价格反差
- **难度**：低，一个人能拍

---

### 方向2：老师傅和新手
- **目的**：信任
- **内容方向**：同一道工序对比

### 我推荐先做：方向2「老师傅和新手」
- **为什么是它**：……

## ⚠️ 这次先别做的
直播切片`;

const SB = `说明一段。

| 镜号 | 景别 | 运镜 | 画面 | 台词 | 时长 | 拍摄要点 |
|---|---|---|---|---|---|---|
| 1 | 全景 | 固定 | 车间 | 凌晨四点 | 3s | 延时 |
| 2 | 特写 | 推镜 | 纱线 | 分三种 | 5s | |
| 3 | 特写 | 固定 | 袖口 | 退了 30 件 | 4s | |

**拍摄清单**：领夹麦`;

describe('字段行', () => {
  it('「- **字段**：内容」', () => {
    expect(bulletFields('- **字数**：20 字\n- **用的钩子**：反差卡')).toEqual({ 字数: '20 字', 用的钩子: '反差卡' });
  });
});

describe('标题卡', () => {
  it('每个标题一张卡，钩子去掉括号说明，首选按投放建议点名', () => {
    const r = parseTitleCards(TITLE)!;
    expect(r.cards.map((c) => c.title)).toEqual(['凌晨四点的毛衣车间，便宜是从这里省出来的', '199 的毛衣要过 7 道手']);
    expect(r.cards[0].hook).toBe('反差卡');
    expect(r.cards[0].motive).toBe('好奇');
    expect(r.cards.map((c) => c.recommended)).toEqual([false, true]);
    // 投放建议不当成标题，留给文档卡
    expect(r.parts.footer).toContain('投放建议');
  });
  it('认不出字数和钩子（不是标题板块的格式）返回 null', () => {
    expect(parseTitleCards('### 1. 随便\n正文\n\n### 2. 再来\n正文')).toBeNull();
  });
});

describe('方向卡', () => {
  it('推荐的方向排第一；一句话取核心思路，没有就取内容方向；开头和结尾段落都留着', () => {
    const r = parseDirectionCards(DIRECTION)!;
    expect(r.cards[0].title).toBe('老师傅和新手');
    expect(r.cards[0].recommended).toBe(true);
    expect(r.cards[0].idea).toBe('同一道工序对比');
    expect(r.cards[1].idea).toBe('开头价格反差');
    expect(r.cards[1].tags).toEqual(['涨粉', '难度 低']);
    expect(r.parts.intro).toContain('开头一段');
    expect(r.parts.footer).toContain('这次先别做的');
  });
});

describe('分镜表', () => {
  it('和系统核对同一条认行规则；表格前后的说明原样留下；景别分布按顺序', () => {
    const r = parseShotTable(SB)!;
    expect(r.rows.map((x) => x.no)).toEqual(['1', '2', '3']);
    expect(r.rows[0].note).toBe('延时');
    expect(r.before).toBe('说明一段。');
    expect(r.after).toContain('拍摄清单');
    expect(r.sizes).toEqual([{ name: '特写', n: 2 }, { name: '全景', n: 1 }]);
  });
  it('没有镜头表返回 null', () => {
    expect(parseShotTable('## 分镜\n只有文字')).toBeNull();
  });
});

describe('页面接上了', () => {
  it('标题、方向、分镜三页都用 renderBody，拆不出来照旧文档卡', () => {
    expect(read('app/dashboard/title/page.tsx')).toContain('renderBody={(view, ctx) => (parseTitleCards(view) ? <TitleCards view={view} context={ctx} /> : null)}');
    expect(read('app/dashboard/direction/page.tsx')).toContain('renderBody={(view, ctx) => (parseDirectionCards(view) ? <DirectionCards view={view} context={ctx} /> : null)}');
    expect(read('app/dashboard/storyboard/page.tsx')).toContain('renderBody={(view) => (parseShotTable(view) ? <ShotTable view={view} /> : null)}');
  });
  it('勾选和底部「继续创作」共用；标题带去改脚本时和继续创作一样只改标题', () => {
    expect(read('components/workspace/usePickFlow.ts')).toContain('setSharedPicks(view, picked);');
    expect(read('components/results/ResultCards.tsx')).toContain('usePickFlow({ view, parts: parsed?.parts, source: "title", noun: "标题", context, partial: "title" })');
  });
});

describe('审稿、内容规划、成交理由的结果卡', () => {
  const REVIEW = `### 1. 总评
- **综合得分**：8.2 分（良好）

### 3. 问题清单
1. 🔴 【问题】「家人们，今天给大家揭秘」→【为什么不行】「家人们」是档案里标的不喜欢的称呼 →【改成】「凌晨四点，车间的灯先亮了。」
2. 🟡 【问题】「喜欢的话点个关注吧」→【为什么不行】用问题收尾更自然 →【改成】「你最想看哪道工序？」

### 4. 优化后的完整脚本
凌晨四点，车间的灯先亮了。

### 5. 纯文字文案
凌晨四点。`;

  it('审稿：分数、问题改前改后、严重程度；句中引号留着；优化稿和其余小节分开', async () => {
    const { parseReview } = await import('@/lib/result-cards');
    const r = parseReview(REVIEW)!;
    expect(r.score).toBe('8.2');
    expect(r.grade).toBe('良好');
    expect(r.issues).toEqual([
      { level: 'must', old: '家人们，今天给大家揭秘', why: '「家人们」是档案里标的不喜欢的称呼', fix: '凌晨四点，车间的灯先亮了。' },
      { level: 'suggest', old: '喜欢的话点个关注吧', why: '用问题收尾更自然', fix: '你最想看哪道工序？' },
    ]);
    expect(r.revised).toBe('凌晨四点，车间的灯先亮了。');
    expect(r.rest).toContain('总评');
    expect(r.rest).toContain('纯文字文案');
    expect(r.rest).not.toContain('问题清单');
  });

  it('审稿：没有问题清单或优化稿就不用卡片', async () => {
    const { parseReview } = await import('@/lib/result-cards');
    expect(parseReview('### 1. 总评\n还行')).toBeNull();
  });

  it('内容规划：方向卡和配比（按视频目的 × 本月条数加）', async () => {
    const { parsePlanCards } = await import('@/lib/result-cards');
    const r = parsePlanCards('### 方向1：工序\n- **视频目的**：流量型\n- **本月条数**：6 条\n\n### 方向2：老板娘\n- **视频目的**：人设型\n- **本月条数**：4 条\n\n### 方向3：挑毛衣\n- **视频目的**：流量型\n- **本月条数**：2 条')!;
    expect(r.cards.map((c) => [c.title, c.role, c.count])).toEqual([['工序', '流量型', 6], ['老板娘', '人设型', 4], ['挑毛衣', '流量型', 2]]);
    expect(r.mix).toEqual([{ role: '流量型', n: 8 }, { role: '人设型', n: 4 }]);
  });

  it('成交理由：每张卡的一句话从「为什么成立」和不太适用那一行取', async () => {
    const { dealReasonNotes } = await import('@/lib/result-cards');
    const n = dealReasonNotes('## 适用的成交理由\n\n### 1. 性价比 · 9分\n\n**为什么成立**：工厂直出\n\n## 不太适用\n\n- 颜值高（2分）：不是主打设计款');
    expect(n.get('性价比')).toBe('工厂直出');
    expect(n.get('颜值高')).toBe('不是主打设计款');
  });

  it('页面接上了；成交理由的勾选和保存挪到卡片上，左栏不再列一遍', () => {
    expect(read('app/dashboard/review/page.tsx')).toContain('renderBody={(view) => (parseReview(view) ? <ReviewCards view={view} /> : null)}');
    expect(read('app/dashboard/content-plan/page.tsx')).toContain('renderBody={(view, ctx) => (parsePlanCards(view) ? <PlanCards view={view} context={ctx} /> : null)}');
    const deal = read('app/dashboard/deal-reason/page.tsx');
    expect(deal).toContain('<DealReasonCards view={view} selected={selected} onToggle={toggle} onSave={handleSave}');
    expect(deal).not.toContain('选择要用的成交理由');
  });
});
