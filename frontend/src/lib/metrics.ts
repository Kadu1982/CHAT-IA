import type { Message } from "../api/client";

export interface MessageMetrics {
  tokens_per_second: number;
  eval_count: number;
  eval_duration_ms: number;
  total_duration_ms: number;
  prompt_eval_count?: number;
}

export function formatMetrics(m: MessageMetrics): string {
  return `${m.tokens_per_second} tok/s · ${m.eval_count} tokens · ${(m.total_duration_ms / 1000).toFixed(1)}s`;
}

export function parseStreamMetrics(data: Record<string, unknown>): MessageMetrics | undefined {
  const evalCount = Number(data.eval_count || 0);
  const totalMs = Number(data.total_duration_ms || 0);
  const tps = Number(data.tokens_per_second || 0);
  if (evalCount <= 0 && totalMs <= 0) return undefined;
  return {
    tokens_per_second: tps,
    eval_count: evalCount,
    eval_duration_ms: Number(data.eval_duration_ms || 0),
    total_duration_ms: totalMs,
    prompt_eval_count: Number(data.prompt_eval_count || 0),
  };
}

export function parseApiMetrics(raw: Record<string, unknown> | null | undefined): MessageMetrics | undefined {
  if (!raw) return undefined;
  return parseStreamMetrics(raw);
}

export function toDisplayMessages(messages: Message[]): (Message & { metrics?: MessageMetrics })[] {
  return messages.map((msg) => ({
    ...msg,
    metrics: parseApiMetrics(msg.metrics as Record<string, unknown> | null | undefined),
  }));
}

export function attachMetricsToLastAssistant<T extends { role: string; metrics?: MessageMetrics }>(
  messages: T[],
  metrics: MessageMetrics
): T[] {
  const next = [...messages];
  for (let i = next.length - 1; i >= 0; i--) {
    if (next[i].role === "assistant") {
      next[i] = { ...next[i], metrics };
      break;
    }
  }
  return next;
}
