// 同一 lane 需要等上一次请求保存会话指针，避免两个并发请求串到同一个 Dify 对话。
// key 包含 lane：选题与脚本等不同板块绝不互相等待。
const windows = new Map<string, Promise<void>>();

/**
 * 只保护同一 user + profile + lane 的会话写入窗口。
 * 等待超时后让调用方开新会话继续，绝不把“上一轮未完成”暴露给用户。
 */
export async function acquireCreationWindow(userId: string, profileId: string | null, signal: AbortSignal, lane = 'default'): Promise<() => void> {
  signal.throwIfAborted();
  const key = JSON.stringify([userId, profileId, lane]);
  const previous = windows.get(key) ?? Promise.resolve();
  let resolve!: () => void;
  const done = new Promise<void>((finish) => { resolve = finish; });
  const tail = previous.then(() => done);
  windows.set(key, tail);
  const release = () => {
    resolve();
    void tail.then(() => { if (windows.get(key) === tail) windows.delete(key); });
  };
  const wait = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
  let onAbort: (() => void) | undefined;
  try {
    await Promise.race([previous, new Promise<never>((_, reject) => {
      onAbort = () => reject(wait.reason);
      wait.addEventListener('abort', onAbort, { once: true });
      if (wait.aborted) onAbort();
    })]);
    wait.throwIfAborted();
    return release;
  } catch {
    // The pending tail must be removed even when this request starts a fresh conversation.
    release();
    return () => {};
  } finally {
    if (onAbort) wait.removeEventListener('abort', onAbort);
  }
}
