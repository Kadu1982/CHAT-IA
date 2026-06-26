import { MessageSquarePlus, Search, Trash2, X } from "lucide-react";
import type { Conversation, GpuStatusResponse, ModelInfo } from "../api/client";
import type { MessageMetrics } from "../lib/metrics";
import { GpuStatusCard } from "./GpuStatusCard";

interface SidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  search: string;
  mobileOpen: boolean;
  onMobileClose: () => void;
  onSearchChange: (value: string) => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  gpuStatus?: GpuStatusResponse;
  models?: ModelInfo[];
  selectedModel?: string;
  gpuLoading?: boolean;
  modelDisabled?: boolean;
  lastMetrics?: MessageMetrics | null;
  onModelChange?: (model: string) => void;
}

export function Sidebar({
  conversations,
  activeId,
  search,
  mobileOpen,
  onMobileClose,
  onSearchChange,
  onSelect,
  onNew,
  onDelete,
  gpuStatus,
  models,
  selectedModel,
  gpuLoading,
  modelDisabled,
  lastMetrics,
  onModelChange,
}: SidebarProps) {
  const filtered = conversations.filter((c) =>
    c.title.toLowerCase().includes(search.toLowerCase())
  );

  const handleSelect = (id: string) => {
    onSelect(id);
    onMobileClose();
  };

  const handleNew = () => {
    onNew();
    onMobileClose();
  };

  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          aria-label="Fechar menu"
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
          onClick={onMobileClose}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-full w-[min(85vw,18rem)] flex-col border-r border-surface-border bg-surface-elevated transition-transform duration-200 ease-out md:static md:z-auto md:w-72 md:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        <div className="flex items-center justify-between border-b border-surface-border p-3 safe-top md:hidden">
          <span className="text-sm font-semibold">Conversas</span>
          <button
            type="button"
            onClick={onMobileClose}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-gray-400 hover:bg-surface-border/50 hover:text-white"
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="border-b border-surface-border p-3 md:p-4">
          <button
            type="button"
            onClick={handleNew}
            className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white transition hover:bg-accent-muted active:scale-[0.98]"
          >
            <MessageSquarePlus size={18} />
            Nova conversa
          </button>
        </div>

        <div className="border-b border-surface-border px-3 py-2 md:px-4 md:py-3">
          <div className="flex min-h-[44px] items-center gap-2 rounded-lg border border-surface-border bg-surface px-3 py-2">
            <Search size={16} className="shrink-0 text-gray-500" />
            <input
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar conversas..."
              className="w-full min-w-0 bg-transparent text-base outline-none placeholder:text-gray-500 md:text-sm"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-gray-500">Nenhuma conversa</p>
          ) : (
            filtered.map((conv) => (
              <div
                key={conv.id}
                className={`group mb-1 flex items-center gap-2 rounded-lg px-3 py-3 transition md:py-2.5 ${
                  activeId === conv.id
                    ? "bg-accent/20 text-white"
                    : "text-gray-300 hover:bg-surface-border/50 active:bg-surface-border/70"
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelect(conv.id)}
                  className="min-h-[44px] flex-1 truncate text-left text-sm md:min-h-0"
                >
                  {conv.title}
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(conv.id)}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center text-gray-400 opacity-100 hover:text-red-400 md:min-h-0 md:min-w-0 md:opacity-0 md:group-hover:opacity-100"
                  title="Excluir"
                  aria-label="Excluir conversa"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))
          )}
        </div>

        <GpuStatusCard
          status={gpuStatus}
          models={models}
          selectedModel={selectedModel}
          loading={gpuLoading}
          disabled={modelDisabled}
          metrics={lastMetrics}
          onModelChange={onModelChange}
        />
      </aside>
    </>
  );
}
