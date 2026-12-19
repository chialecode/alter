import { EventSourceParserStream } from 'eventsource-parser/stream';
import { z } from 'zod';
import type { SearchResult, Turn } from '../shared/workspace';

const endpoint = 'https://api.deepseek.com/chat/completions';
const call = z.object({ type: z.string().optional(), status: z.string().optional() });
const annotation = z.object({
  type: z.literal('url_citation'),
  url_citation: z.object({ url: z.url({ protocol: /^https?$/ }), title: z.string().nullish() }),
});
const chunk = z.object({
  choices: z.array(
    z.object({
      delta: z
        .object({
          content: z.string().nullish(),
          annotations: z.array(z.unknown()).nullish(),
          server_tool_calls: z.array(z.object({ calls: z.array(call) })).nullish(),
        })
        .nullish(),
      server_tool_event: z.object({ type: z.string(), call: call.nullish() }).nullish(),
      finish_reason: z.string().nullish(),
    }),
  ),
});

function updateSearch(search: SearchResult, choice: z.infer<typeof chunk>['choices'][number]) {
  const event = choice.server_tool_event;
  if (event?.type === 'call_started') search.status = 'searching';
  const calls = choice.delta?.server_tool_calls?.flatMap((step) => step.calls) ?? [];
  if (event?.call) calls.push(event.call);
  for (const item of calls) {
    if (item.status === 'completed') search.status = 'completed';
    if (item.status === 'failed' && search.status !== 'completed') search.status = 'failed';
  }
  for (const entry of choice.delta?.annotations ?? []) {
    const parsed = annotation.safeParse(entry);
    if (!parsed.success) continue;
    const { url, title } = parsed.data.url_citation;
    if (search.sources.some((source) => source.url === url)) continue;
    search.sources.push({ url, title: title || new URL(url).hostname });
    search.status = 'completed';
  }
}

export class ReplyError extends Error {}

const errors: Record<number, string> = {
  400: '请求格式或上下文长度有误，请尝试新对话。',
  401: '密钥无效，请在模型设置中更换。',
  402: 'DeepSeek 账户余额不足。',
  429: '请求过于频繁，请稍后重试。',
};

export interface Message {
  role: 'user' | 'assistant';
  content: string;
}

export async function* reply(
  key: string,
  messages: Message[],
  { model, search }: Pick<Turn, 'model' | 'search'>,
  signal: AbortSignal,
) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      thinking: { type: 'disabled' },
      tools: search ? [{ type: 'deepseek_web_search' }] : undefined,
    }),
    redirect: 'error',
    signal,
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new ReplyError(errors[response.status] ?? 'DeepSeek 请求失败，请稍后重试。');
  }
  const events = response.body
    .pipeThrough(new TextDecoderStream('utf-8', { fatal: true }))
    .pipeThrough(new EventSourceParserStream({ onError: 'terminate', maxBufferSize: 1024 * 1024 }));
  let finished = false;
  for await (const event of events) {
    signal.throwIfAborted();
    if (event.data.trim() === '[DONE]') {
      if (finished) return;
      break;
    }
    const choice = chunk.parse(JSON.parse(event.data)).choices[0];
    if (!choice) continue;
    if (search) updateSearch(search, choice);
    if (choice.delta?.content || choice.server_tool_event) yield choice.delta?.content ?? '';
    if (choice.finish_reason === 'length') throw new ReplyError('已达到长度限制，回答未完成。');
    if (choice.finish_reason && choice.finish_reason !== 'stop') break;
    finished = choice.finish_reason === 'stop';
  }
  throw new ReplyError('响应中断，回答未完成。');
}
