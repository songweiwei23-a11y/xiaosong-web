import { describe, expect, it } from 'vitest';
import { generationLane } from '@/lib/generation-lane';
import { acquireCreationWindow } from '@/lib/creation-window-lock';

describe('创作板块隔离', () => {
  it('选题和脚本拥有不同 lane', () => {
    expect(generationLane('选题策划')).toBe('topic');
    expect(generationLane('脚本生成')).toBe('script');
    expect(generationLane('选题策划')).not.toBe(generationLane('脚本生成'));
  });

  it('同一 lane 串行、不同 lane 并发，且不会向用户抛旧任务提示', async () => {
    const signal = new AbortController().signal;
    const first = await acquireCreationWindow('user-a', 'profile-a', signal, 'topic');
    const script = await acquireCreationWindow('user-a', 'profile-a', signal, 'script');
    let secondReady = false;
    const second = acquireCreationWindow('user-a', 'profile-a', signal, 'topic').then((release) => { secondReady = true; return release; });
    await Promise.resolve();
    expect(secondReady).toBe(false);
    script();
    first();
    (await second)();
    expect(secondReady).toBe(true);
  });
});
