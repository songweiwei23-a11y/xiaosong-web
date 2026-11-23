import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseTopicCard } from '@/lib/topic-card';
import { remainingFor, type ShellStatus } from '@/components/shell/shellStatus';

/**
 * 界面还原阶段 4（2026-11-23）：创作工作区按设计稿 T2，先做选题策划样板。
 * 共用一层（各工作区页面不用改）：通栏横幅、左栏一整张「填写条件」白卡（编号分段、标签在上、吸底生成）、
 * 结果工具条；选题页：选题卡（勾选、序号、标签、四格要点），拆不出来退回 Markdown。
 */
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

const TOPIC = `## 选题1：工厂老板娘的一天：凌晨四点的车间

**0️⃣ 视频目的**
人设型——让人信「便宜是因为工厂直出」

**视频任务**
让观众相信便宜是因为工厂直出

**🅰 打法**
36计·第5计 对比法：两件同价毛衣摆一起比

**1️⃣ 爆款元素**
反差＋人群｜老板娘凌晨四点在车间

**2️⃣ 开篇钩子**
“凌晨四点，车间的灯先亮了。”

**3️⃣ 内容方向及目的（重中之重！）**
- 核心内容方向：工厂直出
- 场景设置：车间

**4️⃣ 脚本结构**
早、中、晚三段，每段一道工序

**5️⃣ 结尾行动指令**
问观众最想看哪道工序
`;

describe('选题卡：从固定栏目里摘四格和标签', () => {
  it('栏目名单独一行、内容在下一行（线上真实写法）', () => {
    const f = parseTopicCard(TOPIC)!;
    expect(f.role).toBe('人设型');
    expect(f.purpose).toBe('让观众相信便宜是因为工厂直出');
    expect(f.tactic).toBe('第 5 计 对比法');
    expect(f.elements).toEqual(['反差', '人群']);
    expect(f.hook).toBe('“凌晨四点，车间的灯先亮了。”');
    expect(f.structure).toBe('早、中、晚三段，每段一道工序');
    expect(f.ending).toBe('问观众最想看哪道工序');
  });

  it('栏目名和内容写在同一行也认；没有「视频任务」时目的取视频目的后半句', () => {
    const f = parseTopicCard('**0️⃣ 视频目的**：流量型，教人挑毛衣\n**2️⃣ 开篇钩子**：两件都 199\n**4️⃣ 脚本结构**：摸、拉、看三处\n**5️⃣ 结尾行动指令**：点关注')!;
    expect(f.role).toBe('流量型');
    expect(f.purpose).toBe('教人挑毛衣');
    expect(f.hook).toBe('两件都 199');
    expect(f.ending).toBe('点关注');
  });

  it('用户不要开篇钩子时，开头那格空着（不把「不需要」当开头）', () => {
    expect(parseTopicCard(TOPIC.replace('“凌晨四点，车间的灯先亮了。”', '用户本次不需要开篇钩子'))!.hook).toBeNull();
  });

  it('打法写成长句、没有标准名时不当标签', () => {
    expect(parseTopicCard(TOPIC.replace('36计·第5计 对比法：两件同价毛衣摆一起比', '用实拍回答观众的问题'))!.tactic).toBeNull();
  });

  it('栏目对不上（四格认不出两格）返回 null，页面退回 Markdown', () => {
    expect(parseTopicCard('## 选题1：随便写写\n\n这条就讲讲工厂。\n\n大概拍一下车间。')).toBeNull();
  });
});

describe('工作区骨架：通栏横幅 + 表单卡 + 结果栏', () => {
  const layout = read('components/workspace/WorkspaceLayout.tsx');
  it('横幅位在两栏上方，PageHeader 在工作区里挂过去（portal），不在里就原地画', () => {
    expect(layout).toMatch(/<div ref=\{setSlot\} className="shrink-0 empty:hidden" \/>/);
    const header = read('components/workspace/PageHeader.tsx');
    expect(header).toMatch(/if \(slot !== undefined\) return slot \? createPortal\(header, slot\) : null;/);
  });
  it('左栏是一整张白卡：头部标题 + 带入说明、中间滚动、底部吸底区', () => {
    expect(layout).toContain('kw-form glass-panel');
    expect(layout).toContain('<InFormCardContext.Provider value={true}>');
    expect(layout).toMatch(/\{footer\}\s*<\/aside>/);
  });
  it('卡里的分段自动编号（CSS 计数器），自动带上的信息面板不占号', () => {
    const css = read('app/globals.css');
    expect(css).toMatch(/\.kw-form-body \{\s*counter-reset: kwform;/);
    expect(css).toMatch(/\.kw-sec-num::before \{\s*content: counter\(kwform\);/);
    expect(read('components/form/CollapsibleSection.tsx')).toContain('{numbered && <span aria-hidden className="kw-sec-num" />}');
    expect(read('components/workspace/AccountUpdatesPanel.tsx')).toContain('<CollapsibleSection numbered={false}');
    expect(read('components/workspace/MaterialLibraryPanel.tsx')).toContain('<CollapsibleSection numbered={false}');
  });
});

describe('横幅右侧：本期还剩几次、历史按钮；流水线做过的打勾', () => {
  const quota = (q: Partial<NonNullable<ShellStatus['quota']>>): ShellStatus['quota'] =>
    ({ planName: '专业会员', monthUsed: 0, tightest: null, features: null, totalLimit: 0, totalUsed: 0, ...q });
  it('分功能制按该功能算；总量制按总池子算；不限量或不计次的功能不显示', () => {
    expect(remainingFor(quota({ features: [{ feature: 'topic', featureName: '选题策划', used: 8, total: 120, remaining: 112 }] }), 'topic')).toBe(112);
    expect(remainingFor(quota({ features: [] }), 'topic')).toBeNull();
    expect(remainingFor(quota({ totalLimit: 300, totalUsed: 46 }), 'topic')).toBe(254);
    expect(remainingFor(quota({}), 'topic')).toBeNull();
    expect(remainingFor(quota({ totalLimit: 300 }), null)).toBeNull();
  });
  it('流水线：正在做的作品做过的环节打勾，当前这步写「· 现在」', () => {
    const header = read('components/workspace/PageHeader.tsx');
    expect(header).toContain('const isDone = !isNow && doneHrefs.has(s.href);');
    expect(header).toContain('{isNow && <span className="font-bold">· 现在</span>}');
  });
  it('历史面板登记标题和条数，横幅按钮点了展开并滚过去', () => {
    const panel = read('components/workspace/HistoryPanel.tsx');
    expect(panel).toContain('useRegisterHistory(items.length ? { title, count: items.length } : null);');
    expect(panel).toContain('id={HISTORY_ANCHOR}');
  });
});

describe('选题页样板', () => {
  const page = read('app/dashboard/topic/page.tsx');
  it('生成按钮挪进表单卡吸底区，说明里的时长和扣次都有出处', () => {
    expect(page).toMatch(/footer=\{\s*<GenerateFooter/);
    expect(page).toContain('生成成功才扣 1 次');
    expect(page).not.toContain('className={GENERATE_BTN}');
  });
  it('设计稿的段：爆款元素、这批选题的目的分开，生成数量在进阶设置前面', () => {
    const at = (s: string) => page.indexOf(s);
    expect(at('title="爆款元素"')).toBeGreaterThan(0);
    expect(at('title="这批选题的目的"')).toBeGreaterThan(at('title="爆款元素"'));
    expect(at('title="生成数量与难度"')).toBeGreaterThan(at('title="这批选题的目的"'));
    expect(at('title="进阶设置"')).toBeGreaterThan(at('title="生成数量与难度"'));
  });
  it('拆得出选题卡才用卡片，否则照旧 Markdown + 「挑一条接着做」', () => {
    expect(page).toMatch(/renderBody=\{\(view\) => parseTopicCards\(view\) \?/);
    expect(page).toContain('{!isGenerating && !cardsShown && (');
  });
  it('勾选只勾一次：卡片的勾选告诉底部「继续创作」，那里不再列勾选框', () => {
    const links = read('components/workspace/CreationLinks.tsx');
    expect(links).toContain('const picked = sharedPicks ?? localPicked;');
    expect(links).toContain('{selectable && !sharedPicks && pickOpen && <div className="mb-3">');
    expect(read('components/topic/TopicCards.tsx')).toContain('setSharedPicks(view, picked);');
  });
  it('工具条有结果卡时，复制下载这些收进「更多」，不挤掉全选、收藏、带去写脚本', () => {
    const rp = read('components/workspace/ResultPanel.tsx');
    expect(rp).toMatch(/return showCards\s*\? <MoreActions>\{actions\}<\/MoreActions>/);
    // 工具条卡要盖在结果卡上面，下拉才不被下面的卡片挡住
    expect(rp).toContain('glass-panel relative z-10 flex flex-wrap items-center');
  });
});
