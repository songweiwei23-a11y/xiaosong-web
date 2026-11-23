import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { buildTodos } from '@/components/shell/todos';
import type { ShellStatus } from '@/components/shell/shellStatus';
import type { SetupStep } from '@/lib/setup-progress';
import type { Work } from '@/lib/works';

/**
 * 界面还原阶段 2（2026-11-23）：外壳——侧边栏重新分组、档案卡置顶、会员卡、顶栏搜索和铃铛。
 */
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

const DAY = 86_400_000;
const now = Date.parse('2026-11-23T12:00:00+08:00');
const work = (over: Partial<Work>): Work => ({
  id: 'w', title: '作品', profile_id: null, is_done: false, created_at: '', updated_at: '', stages: [], doneCount: 0, ...over,
});
const base: ShellStatus = {
  loaded: true, quota: null, account: null, works: [], counts: { active: 0, toShoot: 0, published: 0 }, published: [], libraryCount: 0, tasks: [],
};
const step = (key: SetupStep['key'], done: boolean): SetupStep => ({ key, index: 1, title: key === 'brief' ? '生成创作简报' : key, why: '为什么', href: `/x/${key}`, done });

describe('要你处理：排队顺序和第一条实心按钮', () => {
  it('什么事都没有时是空的', () => {
    expect(buildTodos(base, [step('profile', true)], now)).toEqual([]);
  });

  it('发了没录数据 → 生成被打断 → 地基没打完 → 额度快用完 → 做好了没拍', () => {
    const s: ShellStatus = {
      ...base,
      published: [work({ id: 'p1', title: '199 的毛衣', shoot_status: 'published', published_at: new Date(now - 3 * DAY).toISOString() })],
      tasks: [{ id: 't', task_type: '脚本生成#abc', status: 'recoverable_failed', stage: '', created_at: '' }],
      quota: { planName: '专业会员', monthUsed: 46, tightest: { featureName: '脚本生成', used: 117, total: 120, remaining: 3, percentage: 97.5 }, features: null, totalLimit: 0, totalUsed: 117 },
      counts: { active: 2, toShoot: 1, published: 1 },
    };
    const todos = buildTodos(s, [step('profile', true), step('brief', false)], now);
    expect(todos.map((t) => t.key)).toEqual(['metrics-p1', 'interrupted', 'setup-brief', 'quota', 'to-shoot']);
    expect(todos[0].title).toContain('发了 3 天');
    expect(todos[0].action?.primary).toBe(true);
    expect(todos.slice(1).every((t) => !t.action?.primary)).toBe(true);
    // 被打断的任务按板块名找回去（带范围的任务类型去掉 # 后面的部分）
    expect(todos[1].desc).toContain('脚本生成');
    expect(todos[1].action?.href).toBe('/dashboard/script');
    expect(todos[3].title).toBe('脚本生成本期只剩 3 次');
  });

  it('还在跑的任务不算「被打断」；额度宽裕时不提醒', () => {
    const s: ShellStatus = {
      ...base,
      tasks: [{ id: 't', task_type: '选题策划', status: 'generating', stage: '', created_at: '' }],
      quota: { planName: '专业会员', monthUsed: 3, tightest: { featureName: '选题策划', used: 3, total: 120, remaining: 117, percentage: 2.5 }, features: null, totalLimit: 0, totalUsed: 3 },
    };
    expect(buildTodos(s, [], now)).toEqual([]);
  });
});

describe('侧边栏：6 组、一项不少、档案卡在顶、会员卡在底', () => {
  const src = read('components/dashboard/Sidebar.tsx');

  it('分组顺序：工作台 / 内容创作 / 素材与复盘 / 账号 / 学习与帮助 / 账户', () => {
    const ids = [...src.matchAll(/^\s{4}id: "(\w+)",$/gm)].map((m) => m[1]);
    expect(ids).toEqual(['overview', 'create', 'review', 'operate', 'learn', 'account']);
  });

  it('29 个入口都还在', () => {
    const names = [...src.matchAll(/\{ name: "([^"]+)", href: "\/dashboard[^"]*"/g)].map((m) => m[1]);
    expect(names).toHaveLength(29);
    for (const n of ['工作台', '自由对话', '创作进度', '内容规划', '审稿优化', '素材库', '月报', '对标 & 热点', '前采建档', '个人档案', '新手课堂', '知识库', '使用说明', '我的账户', '会员中心']) {
      expect(names, n).toContain(n);
    }
  });

  it('档案卡在品牌下面、菜单上面；会员卡在菜单下面', () => {
    const profile = src.indexOf('<ProfileSwitcher />');
    const nav = src.indexOf('<nav className="flex-[1_0_auto]');
    const member = src.indexOf('<MemberCard />');
    expect(profile).toBeGreaterThan(0);
    expect(profile).toBeLessThan(nav);
    expect(member).toBeGreaterThan(nav);
  });
});

describe('顶栏：搜索、生成中、铃铛', () => {
  it('布局里装上了搜索、生成中胶囊、铃铛', () => {
    const layout = read('app/dashboard/layout.tsx');
    for (const c of ['<SearchPalette />', '<GenerationChip />', '<TodoBell />', '<GuideChip', '<AmbientPill />', '<ThemeToggle />', '<UserProfile />']) {
      expect(layout, c).toContain(c);
    }
  });

  it('搜索只调现有的列表接口，不加后台', () => {
    const src = read('components/shell/SearchPalette.tsx');
    expect(src).toMatch(/listWorks\(60\)/);
    expect(src).toMatch(/\/api\/script-history\?taskType=all/);
    expect(src).toMatch(/\/api\/library\?limit=/);
    expect(src).toMatch(/e\.ctrlKey \|\| e\.metaKey/);
  });

  it('生成中胶囊不显示假百分比', () => {
    const src = read('components/shell/TopBarItems.tsx');
    expect(src).not.toMatch(/%<\/|\{\s*\w+\s*\}%/);
  });
});

describe('「我在跑的生成任务」接口：只读、只看自己的、不带正文', () => {
  const src = read('app/api/generation-tasks/active/route.ts');
  it('按当前用户过滤，只取摘要列', () => {
    expect(src).toContain("requireUser()");
    expect(src).toMatch(/\.eq\('user_id', guard\.userId!\)/);
    const cols = src.match(/\.select\('([^']+)'\)/)?.[1] ?? '';
    expect(cols).toBeTruthy();
    expect(cols).not.toMatch(/result|input|prompt/);
  });
  it('只有 GET，没有写操作', () => {
    expect(src).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
    expect(src).not.toMatch(/\.(insert|update|upsert|delete)\(/);
  });
});
