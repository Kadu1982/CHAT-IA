import { useCallback, useRef, useState } from "react";

interface UseChatStreamOptions {
  onToken?: (content: string) => void;
  onToolCall?: (name: string, args: Record<string, unknown>) => void;
  onToolResult?: (name: string, result: string) => void;
  onStatus?: (message: string) => void;
  onDone?: (data: Record<string, unknown>, conversationId: string) => void | Promise<void>;
  onStreamEnd?: (conversationId: string) => void | Promise<void>;
  onError?: (message: string) => void;
  onContextTruncated?: (message: string) => void;
}

export function useChatStream(options: UseChatStreamOptions = {}) {
  const [isStreaming, setIsStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const sendMessage = useCallback(async (conversationId: string, message: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);
    let receivedDone = false;

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation_id: conversationId, message }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        throw new Error(`Falha no chat: HTTP ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";

        for (const part of parts) {
          if (!part.trim()) continue;

          let event = "message";
          let dataStr = "";

          for (const line of part.split("\n")) {
            if (line.startsWith("event:")) {
              event = line.slice(6).trim();
            } else if (line.startsWith("data:")) {
              dataStr += line.slice(5).trim();
            }
          }

          if (!dataStr) continue;
          let data: Record<string, unknown> = {};
          try {
            data = JSON.parse(dataStr);
          } catch {
            data = { raw: dataStr };
          }

          const opts = optionsRef.current;
          if (event === "token") {
            opts.onToken?.(typeof data.content === "string" ? data.content : "");
          } else if (event === "tool_call") {
            opts.onToolCall?.(
              typeof data.name === "string" ? data.name : "",
              (data.arguments as Record<string, unknown>) || {}
            );
          } else if (event === "tool_result") {
            opts.onToolResult?.(
              typeof data.name === "string" ? data.name : "",
              typeof data.result === "string" ? data.result : ""
            );
          } else if (event === "status") {
            opts.onStatus?.(typeof data.message === "string" ? data.message : "");
          } else if (event === "done") {
            receivedDone = true;
            await opts.onDone?.(data, conversationId);
          } else if (event === "error") {
            opts.onError?.(typeof data.message === "string" ? data.message : "Erro desconhecido");
          } else if (event === "context_truncated") {
            opts.onContextTruncated?.(typeof data.message === "string" ? data.message : "");
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        optionsRef.current.onError?.((err as Error).message);
      }
    } finally {
      setIsStreaming(false);
      if (!receivedDone && !controller.signal.aborted) {
        await optionsRef.current.onStreamEnd?.(conversationId);
      }
    }
  }, []);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
  }, []);

  return { sendMessage, isStreaming, cancel };
}
