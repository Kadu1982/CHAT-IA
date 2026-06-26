import { useEffect, useRef } from "react";
import { Bot, Loader2, Send, Settings, User, Wrench } from "lucide-react";
import type { Message } from "../api/client";
import { ToolCallCard } from "./ToolCallCard";
import { MetricsBadge } from "./MetricsBadge";
import type { MessageMetrics } from "../lib/metrics";

export type { MessageMetrics };

export interface LiveToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  result?: string;
  status: "running" | "done";
}

export interface DisplayMessage extends Message {
  isStreaming?: boolean;
  streamStatus?: string;
  liveToolCalls?: LiveToolCall[];
  metrics?: MessageMetrics;
}

interface ChatWindowProps {
  messages: DisplayMessage[];
  input: string;
  isStreaming: boolean;
  banner?: string | null;
  canLoadMore?: boolean;
  loadingOlder?: boolean;
  onLoadMore?: () => void;
  onInputChange: (value: string) => void;
  onSend: () => void;
  onOpenSettings?: () => void;
}

export function ChatWindow({
  messages,
  input,
  isStreaming,
  banner,
  canLoadMore,
  loadingOlder,
  onLoadMore,
  onInputChange,
  onSend,
  onOpenSettings,
}: ChatWindowProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastMessageIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    const lastMessageId = messages[messages.length - 1]?.id;
    const shouldStickToBottom = isStreaming || lastMessageId !== lastMessageIdRef.current;
    if (shouldStickToBottom) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
    lastMessageIdRef.current = lastMessageId;
  }, [messages, isStreaming]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && input.trim()) onSend();
    }
  };

  return (
    <div className="flex h-full flex-1 flex-col">
      {banner && (
        <div className="border-b border-accent/30 bg-accent/10 px-3 py-2 text-center text-xs text-accent sm:px-4 sm:text-sm">
          {banner}
        </div>
      )}

      <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-6 sm:py-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-2 text-center text-gray-500">
            <Bot size={40} className="mb-3 h-10 w-10 opacity-40 sm:mb-4 sm:h-12 sm:w-12" />
            <p className="text-base sm:text-lg">Inicie uma conversa</p>
            <p className="mt-1 text-xs sm:text-sm">Selecione um modelo e envie sua primeira mensagem.</p>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-4xl space-y-4 sm:space-y-6">
            {canLoadMore && onLoadMore && (
              <div className="flex justify-center pb-2">
                <button
                  type="button"
                  onClick={onLoadMore}
                  disabled={loadingOlder}
                  className="rounded-lg border border-surface-border px-3 py-2 text-xs text-gray-300 hover:bg-surface disabled:opacity-50"
                >
                  {loadingOlder ? "Carregando..." : "Carregar mensagens anteriores"}
                </button>
              </div>
            )}

            {messages.map((msg) => {
              const isUser = msg.role === "user";
              const isTool = msg.role === "tool";

              return (
                <div key={msg.id} className={`flex gap-2 sm:gap-3 ${isUser ? "justify-end" : "justify-start"}`}>
                  {!isUser && (
                    <div
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:mt-1 sm:h-8 sm:w-8 ${
                        isTool ? "bg-amber-500/20 text-amber-300" : "bg-surface-elevated text-gray-300"
                      }`}
                    >
                      {isTool ? <Wrench size={16} /> : <Bot size={16} />}
                    </div>
                  )}

                  <div className={`min-w-0 space-y-2 ${isUser ? "max-w-[92%] sm:max-w-[86%]" : "max-w-[92%] sm:max-w-[82%]"}`}>
                    {msg.liveToolCalls?.map((tc) => (
                      <ToolCallCard
                        key={tc.id}
                        name={tc.name}
                        arguments={tc.arguments}
                        result={tc.result}
                        status={tc.status}
                      />
                    ))}

                    {msg.tool_calls?.map((tc, idx) => (
                      <ToolCallCard
                        key={`${msg.id}-tc-${idx}`}
                        name={tc.function.name}
                        arguments={tc.function.arguments as Record<string, unknown>}
                        status="done"
                      />
                    ))}

                    {isTool && <ToolCallCard name={msg.tool_name || "tool"} result={msg.content} status="done" />}

                    {msg.content && !isTool && (
                      <div
                        className={`whitespace-pre-wrap break-words rounded-2xl px-4 py-3 text-sm leading-relaxed sm:text-[15px] ${
                          isUser
                            ? "bg-accent text-white shadow-sm"
                            : "bg-surface-elevated text-gray-200"
                        }`}
                      >
                        {msg.content}
                      </div>
                    )}

                    {msg.streamStatus && msg.isStreaming && (
                      <p className="text-xs text-gray-500">{msg.streamStatus}</p>
                    )}

                    {msg.metrics && msg.role === "assistant" && !msg.isStreaming && (
                      <MetricsBadge metrics={msg.metrics} />
                    )}

                    {!msg.content &&
                      msg.role === "assistant" &&
                      !msg.isStreaming &&
                      (msg.tool_calls?.length || msg.liveToolCalls?.length) && (
                        <p className="text-sm italic text-gray-500">Resposta via ferramenta</p>
                      )}
                  </div>

                  {isUser && (
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent/20 text-accent sm:mt-1 sm:h-8 sm:w-8">
                      <User size={16} />
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      <div className="border-t border-surface-border bg-surface-elevated px-3 py-2 safe-bottom sm:px-6 sm:py-3">
        <div className="mx-auto flex max-w-4xl items-end gap-2">
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="mb-1 hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-surface-border text-gray-300 transition hover:bg-surface md:flex"
              aria-label="Configurações"
              title="Configurações"
            >
              <Settings size={18} />
            </button>
          )}
          <div className="flex flex-1 items-end gap-2 rounded-2xl border border-surface-border bg-surface px-3 py-2 shadow-sm transition focus-within:border-accent">
            <textarea
              value={input}
              onChange={(e) => onInputChange(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={2}
              disabled={isStreaming}
              placeholder="Mensagem..."
              className="max-h-36 min-h-[44px] flex-1 resize-none bg-transparent py-2 text-base outline-none placeholder:text-gray-500 disabled:opacity-50 sm:text-sm"
            />
            <button
              type="button"
              onClick={onSend}
              disabled={isStreaming || !input.trim()}
              className="mb-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-white transition hover:bg-accent-muted active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Enviar"
            >
              {isStreaming ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
