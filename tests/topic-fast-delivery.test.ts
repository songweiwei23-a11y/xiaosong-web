import { describe, expect, it } from 'vitest';
import { filterDeliveredTopics } from '@/lib/topic-delivery';
import type { TopicSection } from '@/lib/topic-library';

const batch = (titles: string[]) => titles.map((title, index) => `## 选题${index + 1}：${title}\n拍摄一个具体动作。`).join('\n\n');

describe('快速交付选题的确定性去重', () => {
  it('不等待模型二审也会移除历史重复题，并保留可交付正文', () => {
    const history: TopicSection[] = [{ title: '午市为什么总是排队', body: '旧内容' }];
    const result = filterDeliveredTopics(batch(['午市为什么总是排队', '后厨备菜怎么分工']), history, 2);
    expect(result.removed).toBe(1);
    expect(result.count).toBe(1);
    expect(result.text).not.toContain('午市为什么总是排队');
    expect(result.text).toContain('后厨备菜怎么分工');
  });
});
