import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parsePositioningCards } from '@/lib/result-cards';

/**
 * 界面还原阶段 5（2026-11-23）：地基文档页（账号定位样板 + 商业定位、内容定位、创作简报、行业建议、前采建档）。
 * 都换成创作板块的共用骨架；账号定位结果排成「一句话定位 + 六维卡片」，拆不出来照旧文档卡。
 */
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

const POS = `# 🎯 账号定位方案

## 核心结论
工厂老板娘出镜。

## 一句话定位
工厂老板娘，带你看懂一件毛衣到底值多少钱

## 六维地基

### 1. 人设定位
- **人设标签句**：在车间里长大的工厂老板娘
- **验证**：前采里她能讲清每道工序

### 2. 用户定位
- **一句话画像**：30–45 岁的宝妈和上班族
- **为什么是他们、不是另一批**：下单最多

### 3. 内容定位
- **长期提供什么价值**：工厂实拍 + 挑毛衣知识

## 一个没登记过的小节
这一段也不能丢。

## 最大的风险
出镜时间不稳定。`;

describe('账号定位：一句话定位 + 六维卡片', () => {
  it('每一维取约定的结论字段和理由字段；快速版只有三维也出卡', () => {
    const r = parsePositioningCards(POS)!;
    expect(r.oneline).toBe('工厂老板娘，带你看懂一件毛衣到底值多少钱');
    expect(r.dims.map((d) => [d.key, d.conclusion, d.reason])).toEqual([
      ['persona', '在车间里长大的工厂老板娘', '前采里她能讲清每道工序'],
      ['audience', '30–45 岁的宝妈和上班族', '下单最多'],
      ['content', '工厂实拍 + 挑毛衣知识', null],
    ]);
  });

  it('其余小节从原文剪出来原样保留：认不出的小节也在，大标题和「六维地基」空标题不重复', () => {
    const { rest } = parsePositioningCards(POS)!;
    expect(rest).toContain('核心结论');
    expect(rest).toContain('一个没登记过的小节');
    expect(rest).toContain('这一段也不能丢。');
    expect(rest).toContain('最大的风险');
    expect(rest).not.toContain('人设标签句');
    expect(rest).not.toContain('一句话定位');
    expect(rest).not.toContain('六维地基');
    expect(rest).not.toContain('账号定位方案');
  });

  it('没有人设定位或不到三维就不用卡片', () => {
    expect(parsePositioningCards('## 一句话定位\n一句话\n\n### 2. 用户定位\n- **一句话画像**：某某')).toBeNull();
  });

  it('页面：摘要视图不用卡片；「改这条」只在对得上库里那一份时出现，点了打开逐节调整', () => {
    const page = read('app/dashboard/positioning/page.tsx');
    expect(page).toContain('renderBody={viewMode === "summary" ? undefined : (view) => (parsePositioningCards(view) ? <PositioningCards view={view} canEdit={!!editTarget} /> : null)}');
    expect(read('components/positioning/SectionEditor.tsx')).toContain('window.addEventListener(EDIT_SECTION_EVENT, onEdit)');
    expect(read('components/results/ResultCards.tsx')).toContain('window.dispatchEvent(new CustomEvent(EDIT_SECTION_EVENT, { detail: d.key }))');
  });
});

describe('横幅：地基三步', () => {
  it('账号定位、创作简报和两个深挖页画地基三步，按 setup-progress 打勾', () => {
    const header = read('components/workspace/PageHeader.tsx');
    expect(header).toContain('const FOUNDATION_PAGES = new Set(["/dashboard/positioning", "/dashboard/creative-brief", "/dashboard/business-positioning", "/dashboard/content-positioning"]);');
    expect(header).toContain('const { steps: setup } = useSetupProgress();');
  });
  it('定位这一族都按账号定位的额度显示「本期还剩」', () => {
    const header = read('components/workspace/PageHeader.tsx');
    for (const p of ['business-positioning', 'content-positioning', 'creative-brief', 'industry-advice']) {
      expect(header).toContain(`"/dashboard/${p}": "positioning",`);
    }
  });
});

describe('其余地基页换成共用骨架', () => {
  it('深挖页、创作简报、行业建议、前采建档都用 WorkspaceLayout + 吸底生成', () => {
    for (const f of ['components/positioning/DeepDivePage.tsx', 'app/dashboard/creative-brief/page.tsx', 'app/dashboard/industry-advice/page.tsx', 'app/dashboard/interview/page.tsx']) {
      const src = read(f);
      expect(src, f).toContain('<WorkspaceLayout');
      expect(src, f).toContain('<GenerateFooter');
      expect(src, f).toContain('<PageHeader');
    }
  });
  it('扣次说明按实际计费写：深挖、简报、行业建议用账号定位额度；前采建档用自己的次数', () => {
    expect(read('components/positioning/DeepDivePage.tsx')).toContain('生成成功才扣 1 次（账号定位额度）');
    expect(read('app/dashboard/creative-brief/page.tsx')).toContain('生成成功才扣 1 次（账号定位额度）');
    expect(read('app/dashboard/industry-advice/page.tsx')).toContain('生成成功才扣 1 次（账号定位额度）');
    expect(read('app/dashboard/interview/page.tsx')).toContain('用一次「前采建档」次数');
  });
});
