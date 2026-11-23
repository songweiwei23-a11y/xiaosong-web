import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 界面还原阶段 6（2026-11-23）：自由对话按设计稿 PageChat 换样子，逻辑不动。
 */
const page = fs.readFileSync(path.join(process.cwd(), 'app/dashboard/free-chat/page.tsx'), 'utf8');

describe('会话列表', () => {
  it('电脑上是一张卡；手机上仍是浮层（原来的写法不变）', () => {
    expect(page).toMatch(/absolute inset-y-0 left-0 z-30 flex w-64[^"]*md:static[^"]*md:rounded-\[20px\][^"]*md:glass-panel/);
  });
  it('搜对话只按标题在已读出的列表里筛，不另发请求', () => {
    expect(page).toContain('const [convQuery, setConvQuery] = useState("");');
    expect(page).toContain('conversations.filter((c) => !convQuery.trim() || (c.title || "新对话").includes(convQuery.trim()))');
  });
  it('按今天 / 昨天 / 更早分组，每条带轮数和时间', () => {
    expect(page).toMatch(/function dayGroup\(at: number\): string/);
    expect(page).toContain('return diff <= 0 ? "今天" : diff === 1 ? "昨天" : "更早";');
    expect(page).toContain('{rounds > 0 ? `${rounds} 轮 · ` : ""}');
  });
  it('底部「高阶自由模式」卡：有档案才说「自动带上」', () => {
    expect(page).toContain('{creatorContext.profile ? "，自动带上你的账号档案" : "；建了账号档案会自动带上"}');
  });
});

describe('消息和输入', () => {
  it('开物的回答前是「开」字印章头像，回答是文档卡（小节编号、引用块）', () => {
    expect(page).toContain('className="brand-seal flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] font-brand text-[15px] text-white">开</div>');
    expect(page).toContain('<div className="kw-doc prose prose-sm dark:prose-invert max-w-none');
  });
  it('接着问的胶囊只填进输入框，不直接发（发了才扣次数）', () => {
    expect(page).toContain('onClick={() => { setInput(q); setTimeout(() => inputRef.current?.focus(), 30); }}');
    const block = page.slice(page.indexOf('aria-label="接着问"'), page.indexOf('aria-label="接着问"') + 600);
    expect(block).not.toMatch(/sendMessage|handleSend|send\(/);
  });
});
