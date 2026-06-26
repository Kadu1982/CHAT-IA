import { Settings, X } from "lucide-react";
import type { ConversationSettings, ToolInfo } from "../api/client";

interface SettingsPanelProps {
  open: boolean;
  onClose: () => void;
  systemPrompt: string;
  settings: ConversationSettings;
  enabledTools: string[];
  availableTools: ToolInfo[];
  onSystemPromptChange: (value: string) => void;
  onSettingsChange: (settings: ConversationSettings) => void;
  onToolsChange: (tools: string[]) => void;
  onApply: () => void;
}

export function SettingsPanel({
  open,
  onClose,
  systemPrompt,
  settings,
  enabledTools,
  availableTools,
  onSystemPromptChange,
  onSettingsChange,
  onToolsChange,
  onApply,
}: SettingsPanelProps) {
  if (!open) return null;

  const toggleTool = (name: string) => {
    if (enabledTools.includes(name)) {
      onToolsChange(enabledTools.filter((t) => t !== name));
    } else {
      onToolsChange([...enabledTools, name]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="flex h-full w-full max-w-full flex-col border-l border-surface-border bg-surface-elevated shadow-xl sm:max-w-md"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-surface-border px-4 py-3 safe-top sm:px-5 sm:py-4">
          <div className="flex items-center gap-2">
            <Settings size={18} />
            <h2 className="font-semibold">Configurações</h2>
          </div>
          <button type="button" onClick={onClose} className="flex min-h-[44px] min-w-[44px] items-center justify-center text-gray-400 hover:text-white">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
          <div>
            <label className="mb-2 block text-sm text-gray-400">System prompt</label>
            <textarea
              value={systemPrompt}
              onChange={(e) => onSystemPromptChange(e.target.value)}
              rows={5}
              className="w-full rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm outline-none focus:border-accent"
              placeholder="Instruções para o modelo..."
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-gray-400" title="Criatividade: menor = mais preciso, maior = mais variado">
                Temperature
              </label>
              <input
                type="number"
                min={0}
                max={2}
                step={0.1}
                value={settings.temperature}
                onChange={(e) =>
                  onSettingsChange({ ...settings, temperature: Number(e.target.value) })
                }
                className="w-full rounded-lg border border-surface-border bg-surface px-2 py-1.5 text-sm"
              />
              <p className="mt-1 text-[10px] text-gray-600">0 = preciso · 1 = equilibrado · 2 = criativo</p>
            </div>
            <div>
              <label className="mb-1 block text-xs text-gray-400" title="Diversidade: limita o pool de palavras candidatas">
                Top P
              </label>
              <input
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={settings.top_p}
                onChange={(e) => onSettingsChange({ ...settings, top_p: Number(e.target.value) })}
                className="w-full rounded-lg border border-surface-border bg-surface px-2 py-1.5 text-sm"
              />
              <p className="mt-1 text-[10px] text-gray-600">0,9 é o padrão comum</p>
            </div>
            <div>
              <label className="mb-1 block text-xs text-gray-400" title="Janela de contexto em tokens (memória da conversa)">
                Num ctx
              </label>
              <input
                type="number"
                min={512}
                step={512}
                value={settings.num_ctx}
                onChange={(e) => onSettingsChange({ ...settings, num_ctx: Number(e.target.value) })}
                className="w-full rounded-lg border border-surface-border bg-surface px-2 py-1.5 text-sm"
              />
              <p className="mt-1 text-[10px] text-gray-600">Maior = mais histórico, mais lento</p>
            </div>
          </div>

          <div className="rounded-lg border border-surface-border bg-surface px-3 py-3">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={settings.thinking}
                onChange={(e) => onSettingsChange({ ...settings, thinking: e.target.checked })}
                className="mt-1"
              />
              <div>
                <p className="text-sm font-medium text-gray-200">Thinking do modelo</p>
                <p className="text-xs text-gray-500">
                  Desligue para respostas mais diretas e rápidas em modelos que suportam pensamento.
                </p>
              </div>
            </label>
          </div>

          <div>
            <p className="mb-2 text-sm text-gray-400">Ferramentas habilitadas</p>
            <div className="space-y-2">
              {availableTools.map((tool) => (
                <label
                  key={tool.name}
                  className="flex cursor-pointer items-start gap-3 rounded-lg border border-surface-border p-3 hover:bg-surface"
                >
                  <input
                    type="checkbox"
                    checked={enabledTools.includes(tool.name)}
                    onChange={() => toggleTool(tool.name)}
                    className="mt-1"
                  />
                  <div>
                    <p className="text-sm font-medium">
                      {tool.name}
                      {tool.dangerous && (
                        <span className="ml-2 text-xs text-red-400">perigoso</span>
                      )}
                    </p>
                    <p className="text-xs text-gray-500">{tool.description}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="border-t border-surface-border p-4 safe-bottom sm:p-5">
          <button
            type="button"
            onClick={onApply}
            className="min-h-[44px] w-full rounded-lg bg-accent py-2.5 text-sm font-medium text-white hover:bg-accent-muted"
          >
            Aplicar sem reiniciar conversa
          </button>
        </div>
      </div>
    </div>
  );
}
