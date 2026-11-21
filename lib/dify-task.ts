/**
 * 一次性的 Dify 任务：把整段回复收齐再处理（不是边生成边给用户看）。
 * 前采建档的提取、对话修改都是这种——要的是一份 JSON，不是一段流式文字。
 * 只在服务端用。
 */
import { difyEventError, friendlyDifyError } from './dify-errors';
import { completionUsage, type CreationCompletion } from './creation-quota';
import { toDifyFiles } from './chat-attachments-server';
import type { ChatAttachment } from './chat-attachments';
import { hasObviousCutoff } from './result-reconciliation';
import { waitForDifyMessage } from './dify-recover';

const DIFY_BASE_URL = process.env.DIFY_BASE_URL || 'https://api.dify.ai/v1';

/**
 * 调一次「开物」，把整段回复收齐。
 * 校对默认独立执行。明确需要在原会话继续生成时，调用方提供该会话的 id。
 */
export async function askDify(
  query: string,
  userId: string,
  searchQuery: string,
  options: { signal?: AbortSignal; files?: ChatAttachment[]; imageFileIds?: string[]; conversationId?: string } = {}
): Promise<{ ok: true; text: string; completion: Omit<CreationCompletion,'result'> } | { ok: false; message: string }> {
  const res = await fetch(`${DIFY_BASE_URL}/chat-messages`, {
    method: 'POST',
    signal: options.signal,
    headers: { Authorization: `Bearer ${process.env.DIFY_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      inputs: { query, search_query: searchQuery, conversation_history: '', dealReasons: '', web_search_enabled: '0', web_search_note: '本轮不执行联网搜索；依据当前用户材料与可检索的知识库作答，缺少依据的保持未知。' },
      query,
      response_mode: 'streaming',
      user: userId,
      ...(options.conversationId ? { conversation_id: options.conversationId } : {}),
      ...(options.files?.length ? { files: toDifyFiles(options.files) } : {}),
      ...(options.imageFileIds?.length ? { files: options.imageFileIds.map(id => ({ type: 'image', transfer_method: 'local_file', upload_file_id: id })) } : {}),
    }),
  });
  if (!res.ok || !res.body) {
    console.error('[dify-task] Dify 调用失败:', res.status, (await res.text().catch(() => '')).slice(0, 200));
    return { ok: false, message: 'AI 服务暂时不可用，请稍后再试，还不行就刷新页面' };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let terminal: CreationCompletion['terminal'] | undefined;
  let conversationId: string | undefined;
  let messageId: string | undefined;
  let usage: Record<string,unknown> = {};
  try { while (true) {
    const { done, value } = await reader.read();
    buffer += done ? decoder.decode() + '\n' : decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(line.slice(5).trim());
      } catch {
        continue;
      }
      const failure = difyEventError(data);
      if (failure) return { ok: false, message: friendlyDifyError(failure) };
      if (typeof data.conversation_id==='string') conversationId=data.conversation_id;
      if (typeof data.message_id==='string') messageId=data.message_id;
      if (data.event==='message_end' || data.event==='workflow_finished') {
        terminal=data.event;
        usage={...usage,...completionUsage(data)};
      }
      const chunk = typeof data.answer === 'string' ? data.answer : typeof data.text === 'string' ? data.text : '';
      if ((data.event === 'message' || data.event === 'text_chunk') && chunk) text += chunk;
      if (data.event === 'message_replace' && typeof data.answer === 'string') text = data.answer;
    }
    if (done) break;
  } } catch (error) {
    if (!conversationId || !messageId || options.signal?.aborted) throw error;
  } finally { reader.releaseLock(); }
  if (!terminal && conversationId && messageId && !options.signal?.aborted) {
    const recovered = await waitForDifyMessage(conversationId, messageId, userId, { timeoutMs: 60_000, signal: options.signal });
    if (recovered.status === 'done') {
      text = recovered.answer;
      terminal = 'recovered_message';
    } else if (recovered.status === 'error') {
      return { ok: false, message: friendlyDifyError(recovered.message) };
    }
  }
  if (!text.trim()) return { ok:false,message:'这次没读出结果，请重试' };
  if (!terminal) return { ok:false,message:'回答没有完整结束，请重试' };
  if (hasObviousCutoff(text)) return { ok:false,message:'回答在结构标签处中断，请重试' };
  return { ok:true,text,completion:{terminal,conversationId,messageId,usage} };
}

/**
 * 把一个要跑几十秒的任务包成 SSE 回给浏览器：每 5 秒一个心跳，
 * 免得链路上哪一层（Nginx、运营商、浏览器）见连接长时间没动静就掐掉；
 * 最后一条是 task 返回的那个事件（{event:'result', …} 或 {event:'error', message}）。
 */
export function sseTask(task: () => Promise<Record<string, unknown>>, label: string): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };
      const heartbeat = setInterval(() => write(': ping\n\n'), 5_000);
      try {
        write(`data: ${JSON.stringify(await task())}\n\n`);
      } catch (e) {
        console.error(`[${label}] 失败:`, e);
        write(`data: ${JSON.stringify({ event: 'error', message: '和 AI 的连接断了，请重试' })}\n\n`);
      } finally {
        clearInterval(heartbeat);
        if (!closed) {
          try {
            controller.close();
          } catch {
            /* 对面已经关了 */
          }
        }
      }
    },
  });
  return new Response(stream, {
    headers: {
      // 必须是 event-stream：Nginx 的 gzip 会把 text/plain 攒起来压缩，攒够了才往下发
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
