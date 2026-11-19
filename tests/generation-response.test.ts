import { describe, expect, it } from 'vitest';
import { readCode } from './helpers/source';

describe('生成响应文案', () => {
  it('运行时生成路径不再把旧创作锁解释成上一轮未完成', () => {
    const files = [
      'lib/creation-window-lock.ts',
      'app/api/dify/stream/route.ts',
      'app/api/dify/chat/route.ts',
    ];
    for (const file of files) {
      expect(readCode(file)).not.toContain('这个档案的上一轮创作还在进行');
      expect(readCode(file)).not.toContain('上一个任务还没完成');
    }
  });
});
