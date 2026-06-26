import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Menu, Settings } from "lucide-react";
import {
  api,
  type ConversationSettings,
  type Message,
  type ModelInfo,
  type ToolInfo,
} from "./api/client";
import { ChatWindow, type DisplayMessage, type LiveToolCall } from "./components/ChatWindow";
import { SettingsPanel } from "./components/SettingsPanel";
import { Sidebar } from "./components/Sidebar";
import { useChatStream } from "./hooks/useChatStream";
import {
  formatMetrics,
  parseStreamMetrics,
  toDisplayMessages,
} from "./lib/metrics";
import type { MessageMetrics } from "./lib/metrics";

function uid() {
  return Math.random().toString(36).slice(2);
}

const MESSAGES_PAGE_SIZE = 50;

function mergeMessages(existing: DisplayMessage[], incoming: DisplayMessage[]): DisplayMessage[] {
  const byId = new Map<string, DisplayMessage>();
  for (const msg of incoming) byId.set(msg.id, msg);
  for (const msg of existing) byId.set(msg.id, msg);
  return [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export default function App() {
  const queryClient = useQueryClient();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [input, setInput] = useState("");
  const [banner, setBanner] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [liveMessages, setLiveMessages] = useState<DisplayMessage[]>([]);
  const [lastMetrics, setLastMetrics] = useState<MessageMetrics | null>(null);
  const [messageOffset, setMessageOffset] = useState(0);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [draftSystemPrompt, setDraftSystemPrompt] = useState("");
  const [draftSettings, setDraftSettings] = useState<ConversationSettings>({
    temperature: 0.3,
    top_p: 0.5,
    num_ctx: 4096,
    thinking: true,
  });
  const [draftTools, setDraftTools] = useState<string[]>([]);
  const loadedModelRef = useRef<string>("");

  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: api.health,
    refetchInterval: 30000,
    staleTime: 15000,
    refetchOnWindowFocus: false,
  });
  const modelsQuery = useQuery({
    queryKey: ["models"],
    queryFn: api.models,
    refetchInterval: 60000,
    staleTime: 30000,
    refetchOnWindowFocus: false,
  });
  const toolsQuery = useQuery({ queryKey: ["tools"], queryFn: api.tools, staleTime: 5 * 60 * 1000, refetchOnWindowFocus: false });
  const conversationsQuery = useQuery({
    queryKey: ["conversations"],
    queryFn: api.conversations,
    staleTime: 15000,
    refetchOnWindowFocus: false,
  });
  const gpuQuery = useQuery({
    queryKey: ["gpu"],
    queryFn: api.gpu,
    refetchInterval: 2000,
    staleTime: 1000,
    refetchOnWindowFocus: false,
  });

  const activeConversation = useMemo(
    () => conversationsQuery.data?.find((c) => c.id === activeId) || null,
    [conversationsQuery.data, activeId]
  );

  useEffect(() => {
    if (activeConversation) {
      setDraftSystemPrompt(activeConversation.system_prompt);
      setDraftSettings(activeConversation.settings);
      setDraftTools(activeConversation.enabled_tools);
    }
  }, [activeConversation]);

  useEffect(() => {
    const model = activeConversation?.active_model;
    if (!model || loadedModelRef.current === model) return;

    let cancelled = false;
    api
      .loadModel(model)
      .then(() => {
        if (!cancelled) loadedModelRef.current = model;
      })
      .catch(() => {
        if (!cancelled) setBanner(`Não foi possível iniciar o Ollama ou carregar ${model}.`);
      });

    return () => {
      cancelled = true;
    };
  }, [activeConversation?.active_model]);

  const syncMessagesFromServer = useCallback(
    async (conversationId: string, force = false) => {
      const page = await api.messages(conversationId, { limit: MESSAGES_PAGE_SIZE });
      queryClient.setQueryData(["messages", conversationId], page);
      const display = toDisplayMessages(page.messages as Message[]) as DisplayMessage[];
      setMessageOffset(page.offset);
      setLoadingOlderMessages(false);
      setLiveMessages((prev) => {
        if (!force && prev.some((m) => m.isStreaming)) return prev;
        return display;
      });
      const lastWithMetrics = [...display].reverse().find((m) => m.metrics);
      if (lastWithMetrics?.metrics) setLastMetrics(lastWithMetrics.metrics);
      return display;
    },
    [queryClient]
  );

  const loadOlderMessages = useCallback(async () => {
    if (!activeId || loadingOlderMessages || messageOffset <= 0) return;
    const offset = Math.max(messageOffset - MESSAGES_PAGE_SIZE, 0);
    setLoadingOlderMessages(true);
    try {
      const page = await api.messages(activeId, { limit: MESSAGES_PAGE_SIZE, offset });
      const display = toDisplayMessages(page.messages as Message[]) as DisplayMessage[];
      setLiveMessages((prev) => mergeMessages(prev, display));
      setMessageOffset(page.offset);
      queryClient.setQueryData(["messages", activeId], page);
    } finally {
      setLoadingOlderMessages(false);
    }
  }, [activeId, loadingOlderMessages, messageOffset, queryClient]);

  const refreshConversations = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ["conversations"] }),
    [queryClient]
  );

  const handleModelChange = async (model: string) => {
    if (!activeId || !model) return;
    const prev = activeConversation?.active_model;
    const modelInfo = (modelsQuery.data as ModelInfo[] | undefined)?.find((m) => m.name === model);
    const payload: { active_model: string; enabled_tools?: string[] } = { active_model: model };
    if (modelInfo && !modelInfo.supports_tools) {
      payload.enabled_tools = [];
    }
    await api.updateConversation(activeId, payload);
    await api.loadModel(model);
    loadedModelRef.current = model;
    await refreshConversations();
    if (prev && prev !== model) {
      const toolsNote = modelInfo && !modelInfo.supports_tools ? " (tools desativadas)" : "";
      setBanner(`Modelo alterado para ${model}${toolsNote} — o histórico foi mantido`);
      setTimeout(() => setBanner(null), 5000);
    }
  };

  const handleNewConversation = async () => {
    const models = modelsQuery.data || [];
    const conv = await api.createConversation({
      active_model: models[0]?.name || "",
      enabled_tools: (toolsQuery.data || [])
        .filter((t) => t.enabled_by_default)
        .map((t) => t.name),
    });
    await refreshConversations();
    setActiveId(conv.id);
    setInput("");
    setBanner(null);
  };

  const handleDelete = async (id: string) => {
    await api.deleteConversation(id);
    await refreshConversations();
    if (activeId === id) {
      setActiveId(null);
      setLiveMessages([]);
    }
  };

  const handleApplySettings = async () => {
    if (!activeId) return;
    await api.updateConversation(activeId, {
      system_prompt: draftSystemPrompt,
      settings: draftSettings,
      enabled_tools: draftTools,
    });
    await refreshConversations();
    setSettingsOpen(false);
    setBanner("Configurações aplicadas");
    setTimeout(() => setBanner(null), 3000);
  };

  const finalizeStreamingMessage = useCallback(
    (conversationId: string, content?: string, metrics?: MessageMetrics | null) => {
      setLiveMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last?.isStreaming) {
          next[next.length - 1] = {
            ...last,
            content: content ?? last.content,
            metrics: metrics ?? last.metrics,
            isStreaming: false,
            streamStatus: undefined,
          };
        }
        return next;
      });

      queryClient.setQueryData(
        ["messages", conversationId],
        (
          current:
            | {
                messages: Message[];
                total: number;
                offset: number;
                limit: number;
                has_more: boolean;
              }
            | undefined
        ) =>
          current
            ? {
                ...current,
                messages: current.messages.map((msg, index, all) =>
                  index === all.length - 1 && msg.role === "assistant"
                    ? { ...msg, content: content ?? msg.content, metrics: metrics ?? msg.metrics }
                    : msg
                ),
              }
            : current
      );
    },
    [queryClient]
  );

  const { sendMessage, isStreaming } = useChatStream({
    onToken: useCallback((content: string) => {
      setLiveMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last?.isStreaming) {
          next[next.length - 1] = { ...last, content: last.content + content };
        }
        return next;
      });
    }, []),
    onToolCall: useCallback((name: string, args: Record<string, unknown>) => {
      setLiveMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last?.isStreaming) {
          const tool: LiveToolCall = {
            id: uid(),
            name,
            arguments: args,
            status: "running",
          };
          next[next.length - 1] = {
            ...last,
            liveToolCalls: [...(last.liveToolCalls || []), tool],
          };
        }
        return next;
      });
    }, []),
    onToolResult: useCallback((name: string, result: string) => {
      setLiveMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last?.isStreaming && last.liveToolCalls) {
          const tools = last.liveToolCalls.map((tc) =>
            tc.name === name && tc.status === "running"
              ? { ...tc, result, status: "done" as const }
              : tc
          );
          next[next.length - 1] = { ...last, liveToolCalls: tools };
        }
        return next;
      });
    }, []),
    onStatus: useCallback((message: string) => {
      setLiveMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last?.isStreaming) {
          next[next.length - 1] = { ...last, streamStatus: message };
        }
        return next;
      });
    }, []),
    onContextTruncated: useCallback((message: string) => {
      setBanner(message);
    }, []),
    onError: useCallback((message: string) => {
      setBanner(`Erro: ${message}`);
    }, []),
    onDone: useCallback(
      async (data: Record<string, unknown>, conversationId: string) => {
        const metrics = parseStreamMetrics(data);
        const content = typeof data.content === "string" ? data.content : undefined;
        finalizeStreamingMessage(conversationId, content, metrics ?? null);
        if (metrics && metrics.tokens_per_second > 0 && metrics.eval_count > 0) {
          setLastMetrics(metrics);
          setBanner(`Velocidade: ${formatMetrics(metrics)}`);
          setTimeout(() => setBanner(null), 8000);
        }
        refreshConversations();
      },
      [finalizeStreamingMessage, refreshConversations]
    ),
    onStreamEnd: useCallback(
      async (conversationId: string) => {
        finalizeStreamingMessage(conversationId);
        await syncMessagesFromServer(conversationId, true);
        refreshConversations();
      },
      [finalizeStreamingMessage, syncMessagesFromServer, refreshConversations]
    ),
  });

  useEffect(() => {
    if (!activeId) {
      setLiveMessages([]);
      setMessageOffset(0);
      return;
    }
    setMessageOffset(0);
    void syncMessagesFromServer(activeId);
  }, [activeId, syncMessagesFromServer]);

  const handleSend = async () => {
    if (!activeId || !input.trim() || isStreaming) return;
    if (!activeConversation?.active_model) {
      setBanner("Selecione um modelo antes de enviar.");
      return;
    }

    const userMsg: DisplayMessage = {
      id: uid(),
      conversation_id: activeId,
      role: "user",
      content: input.trim(),
      tool_calls: [],
      tool_name: "",
      tool_call_id: "",
      model_used: "",
      created_at: new Date().toISOString(),
    };

    const assistantPlaceholder: DisplayMessage = {
      id: uid(),
      conversation_id: activeId,
      role: "assistant",
      content: "",
      tool_calls: [],
      tool_name: "",
      tool_call_id: "",
      model_used: activeConversation.active_model,
      created_at: new Date().toISOString(),
      isStreaming: true,
      liveToolCalls: [],
    };

    setLiveMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
    const message = input.trim();
    setInput("");
    await sendMessage(activeId, message);
  };

  useEffect(() => {
    if (!activeId && conversationsQuery.data && conversationsQuery.data.length > 0) {
      setActiveId(conversationsQuery.data[0].id);
    }
  }, [conversationsQuery.data, activeId]);

  const ollamaOk = healthQuery.data?.ollama_reachable;

  return (
    <div className="flex h-dvh flex-col bg-surface">
      {!ollamaOk && healthQuery.data && (
        <div className="flex items-center justify-center gap-2 border-b border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300 safe-top sm:px-4 sm:text-sm">
          <AlertCircle size={16} className="shrink-0" />
          <span className="text-center">Servidor LLM indisponível — verifique OLLAMA_BASE_URL</span>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        <Sidebar
          conversations={conversationsQuery.data || []}
          activeId={activeId}
          search={search}
          mobileOpen={sidebarOpen}
          gpuStatus={gpuQuery.data}
          models={(modelsQuery.data as ModelInfo[]) || []}
          selectedModel={activeConversation?.active_model || ""}
          gpuLoading={gpuQuery.isFetching}
          modelDisabled={isStreaming}
          lastMetrics={lastMetrics}
          onModelChange={handleModelChange}
          onMobileClose={() => setSidebarOpen(false)}
          onSearchChange={setSearch}
          onSelect={setActiveId}
          onNew={handleNewConversation}
          onDelete={handleDelete}
        />

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {activeId ? (
            <>
              <header className="flex items-center gap-2 border-b border-surface-border bg-surface-elevated px-3 py-2 safe-top md:hidden">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-gray-300 hover:bg-surface-border/50"
                  aria-label="Abrir conversas"
                >
                  <Menu size={20} />
                </button>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {activeConversation?.title || "Chat IA"}
                </span>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-gray-300 hover:bg-surface-border/50"
                  aria-label="Configurações"
                >
                  <Settings size={18} />
                </button>
              </header>

              <ChatWindow
                messages={liveMessages}
                input={input}
                isStreaming={isStreaming}
                banner={banner}
                canLoadMore={messageOffset > 0}
                loadingOlder={loadingOlderMessages}
                onLoadMore={loadOlderMessages}
                onInputChange={setInput}
                onSend={handleSend}
                onOpenSettings={() => setSettingsOpen(true)}
              />
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center px-4 text-center text-gray-500">
              <p className="text-sm sm:text-base">Selecione ou crie uma conversa para começar.</p>
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="mt-4 min-h-[44px] rounded-lg bg-accent px-4 py-2 text-sm text-white hover:bg-accent-muted md:hidden"
              >
                Ver conversas
              </button>
              <button
                type="button"
                onClick={handleNewConversation}
                className="mt-3 min-h-[44px] rounded-lg border border-surface-border px-4 py-2 text-sm text-gray-300 hover:bg-surface-elevated md:mt-4"
              >
                Nova conversa
              </button>
            </div>
          )}
        </main>
      </div>

      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        systemPrompt={draftSystemPrompt}
        settings={draftSettings}
        enabledTools={draftTools}
        availableTools={(toolsQuery.data as ToolInfo[]) || []}
        onSystemPromptChange={setDraftSystemPrompt}
        onSettingsChange={setDraftSettings}
        onToolsChange={setDraftTools}
        onApply={handleApplySettings}
      />
    </div>
  );
}
