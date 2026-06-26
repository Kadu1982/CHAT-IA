export interface ConversationSettings {
  temperature: number;
  top_p: number;
  num_ctx: number;
  thinking: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  active_model: string;
  system_prompt: string;
  settings: ConversationSettings;
  enabled_tools: string[];
  created_at: string;
  updated_at: string;
}

export interface MessageMetrics {
  tokens_per_second: number;
  eval_count: number;
  eval_duration_ms: number;
  total_duration_ms: number;
  prompt_eval_count?: number;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: "user" | "assistant" | "tool" | "system";
  content: string;
  tool_calls: Array<{
    function: { name: string; arguments: Record<string, unknown> };
  }>;
  tool_name: string;
  tool_call_id: string;
  model_used: string;
  metrics?: MessageMetrics | null;
  created_at: string;
}

export interface MessagePage {
  messages: Message[];
  total: number;
  offset: number;
  limit: number;
  has_more: boolean;
}

export interface ModelInfo {
  name: string;
  size?: number;
  modified_at?: string;
  supports_tools: boolean;
}

export interface ToolInfo {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  enabled_by_default: boolean;
  dangerous: boolean;
}

export interface HealthResponse {
  status: string;
  ollama_reachable: boolean;
  ollama_url: string;
  models_count: number;
  detail: string;
}

export interface GpuStatusResponse {
  gpu: {
    available: boolean;
    detail?: string;
    name?: string;
    memory_used_mb?: number | null;
    memory_total_mb?: number | null;
    utilization_gpu_percent?: number | null;
    temperature_c?: number | null;
    power_draw_w?: number | null;
    power_limit_w?: number | null;
  };
  ollama_model: {
    name: string;
    size_mb: number;
    size_vram_mb?: number;
    processor: string;
    context?: number | null;
    until: string;
    quantization: string;
  } | null;
}

const API_BASE = "/api";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    ...init,
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `HTTP ${response.status}`);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return response.json() as Promise<T>;
}

export const api = {
  health: () => request<HealthResponse>("/health"),
  gpu: () => request<GpuStatusResponse>("/gpu"),
  models: () => request<ModelInfo[]>("/models"),
  loadModel: (model: string) => request<{ status: string; model: string }>(`/models/${encodeURIComponent(model)}/load`, { method: "POST" }),
  tools: () => request<ToolInfo[]>("/tools"),
  conversations: () => request<Conversation[]>("/conversations"),
  createConversation: (body: Partial<Conversation>) =>
    request<Conversation>("/conversations", {
      method: "POST",
      body: JSON.stringify({
        title: "Nova conversa",
        active_model: body.active_model || "",
        system_prompt: body.system_prompt || "",
        settings: body.settings || { temperature: 0.3, top_p: 0.5, num_ctx: 4096, thinking: true },
        enabled_tools: body.enabled_tools || [],
      }),
    }),
  updateConversation: (id: string, body: Partial<Conversation>) =>
    request<Conversation>(`/conversations/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteConversation: (id: string) =>
    request<{ status: string }>(`/conversations/${id}`, { method: "DELETE" }),
  messages: (conversationId: string, params?: { limit?: number; offset?: number }) => {
    const searchParams = new URLSearchParams();
    if (typeof params?.limit === "number") searchParams.set("limit", String(params.limit));
    if (typeof params?.offset === "number") searchParams.set("offset", String(params.offset));
    const query = searchParams.toString();
    return request<MessagePage>(`/conversations/${conversationId}/messages${query ? `?${query}` : ""}`);
  },
};
