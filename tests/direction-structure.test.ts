import { describe, expect, it } from 'vitest';
import { buildDirectionPrompt, clampDirectionCount, DEFAULT_DIRECTION_COUNT } from '@/lib/direction';
import { defaultPickIds, splitCreationItems } from '@/lib/creation-items';

const dirMarkdown = [
  ...Array.from({ length: 8 }, (_, i) => `### 方向${i + 1}：拍法${i + 1}\n- **内容方向**：内容${i + 1}\n- **内容类型**：反向操作\n- **节奏**：第${i + 1}周`),
  '### 我推荐先做：方向8「拍法8」\n- **为什么是它**：最适合现在',
].join('\n\n---\n\n');

describe('创作方向默认勾选', () => {
  it('只勾前五个和推荐的那一个', () => {
    const parts = splitCreationItems(dirMarkdown);
    const ids = defaultPickIds(parts);
    expect(ids).toEqual(expect.arrayContaining(parts.items.slice(0, 5).map((it) => it.id)));
    expect(ids.length).toBeLessThan(parts.items.length);
    const recommended = parts.items.filter((it) => /我推荐/.test(`${it.label}${it.body}`));
    recommended.forEach((it) => expect(ids).toContain(it.id));
  });
});

const base = { purposes: ['fans'], formats: ['any'], count: 5 as const, depth: 'quick' as const };

describe('创作方向只给范围（2026-10-26）：目的、人群、形式、拍法都留给选题层', () => {
  // 2026-11-22 同质化整改：默认 20 → 12、最少 10 → 6（同一账号同一目的硬拆 20 个只能换皮凑数）
  it('方向数最少 6 个，默认 12，可自由填', () => {
    expect(clampDirectionCount(3)).toBe(6);
    expect(clampDirectionCount(13)).toBe(13);
    expect(clampDirectionCount(999)).toBe(40);
    expect(clampDirectionCount(NaN)).toBe(DEFAULT_DIRECTION_COUNT);
    expect(DEFAULT_DIRECTION_COUNT).toBe(12);
  });

  it.skip('有思路、内容方向、切入角度、可展开的选题，并保留方向标题', () => {
    const p = buildDirectionPrompt(base);
    expect(p).toContain('## 📌 这个方向的思路');
    expect(p).toContain('## 🧭 内容方向');
    expect(p).toContain('- **内容方向**：');
    expect(p).toContain('- **切入角度**：');
    expect(p).toContain('- **思路提示**：');
    expect(p).not.toContain('题眼池');
    expect(p).toContain('- **核心目的**：');
    expect(p).toContain('## ⚠️ 这次先别做的');
    expect(p).toContain('### 方向1：');
  });

  it.skip('不出视频目的、对应目的，也不出配比一览（配比在内容规划里定）', () => {
    const p = buildDirectionPrompt({ ...base, mixBlock: '配比：流量型 3 条' });
    expect(p).not.toContain('## 📊 配比一览');
    expect(p).not.toContain('- **视频目的**：');
    expect(p).not.toContain('- **对应目的**：');
  });

  // 2026-10-29 产品方：好的主题系列可以借鉴起号 36 计——清单带上，但只用来找主题；方向仍不填形式
  // 2026-10-29 瘦身：方向层只带计名（找主题用），公式在内容定位和选题层
  it.skip('带 36 计计名找主题，但不让方向填形式（拍法留给选题层）', () => {
    const p = buildDirectionPrompt(base);
    expect(p).toContain('起号 36 计（计名）：第1计 反向操作');
    expect(p).not.toContain('#### 起号 36 计清单');
    expect(p).toContain('方向里不写定用哪一计拍，拍法留给选题层');
    expect(p).not.toContain('- **内容类型**：从下面的 36 计清单里选一计');
  });

  it.skip('不带四大脚本讲法（形式留给选题层）', () => {
    const p = buildDirectionPrompt(base);
    expect(p).not.toContain('## 四大脚本（薛老师）');
    expect(p).not.toContain('- **讲法**：');
  });

  it('禁忌写了不揭秘时，方向里也不出现内幕揭秘', () => {
    const p = buildDirectionPrompt({ ...base, contextBlock: '## 禁忌\n- 不揭秘行业内幕' });
    expect(p).not.toMatch(/\*\*内幕揭秘\*\*/);
  });
});
