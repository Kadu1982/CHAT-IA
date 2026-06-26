import { Activity, Cpu, Gauge } from "lucide-react";
import type { GpuStatusResponse, ModelInfo } from "../api/client";
import type { MessageMetrics } from "../lib/metrics";

interface GpuStatusCardProps {
  status?: GpuStatusResponse;
  models?: ModelInfo[];
  selectedModel?: string;
  metrics?: MessageMetrics | null;
  loading?: boolean;
  disabled?: boolean;
  onModelChange?: (model: string) => void;
}

function formatMb(value?: number | null) {
  if (!value) return "--";
  return `${(value / 1024).toFixed(1)} GB`;
}

function compactModel(name?: string) {
  if (!name) return "Nenhum modelo";
  const last = name.split("/").pop() || name;
  return last.length > 34 ? `${last.slice(0, 31)}...` : last;
}

export function GpuStatusCard({
  status,
  models = [],
  selectedModel = "",
  metrics,
  loading,
  disabled,
  onModelChange,
}: GpuStatusCardProps) {
  const gpu = status?.gpu;
  const model = status?.ollama_model;
  const used = gpu?.memory_used_mb || 0;
  const total = gpu?.memory_total_mb || 0;
  const memoryPercent = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;

  return (
    <div className="mx-3 mb-3 rounded-xl border border-surface-border bg-surface/70 p-3 text-xs text-gray-300 shadow-sm md:mx-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium text-gray-100">
          <Gauge size={15} className="text-accent" />
          GPU em tempo real
        </div>
        <span className={`h-2 w-2 rounded-full ${loading ? "bg-yellow-400" : "bg-emerald-400"}`} />
      </div>

      {!gpu?.available ? (
        <p className="text-gray-500">GPU indisponível no backend</p>
      ) : (
        <>
          <div className="mb-2 truncate text-[11px] text-gray-400" title={gpu.name}>
            {gpu.name}
          </div>
          <div className="mb-2 h-2 overflow-hidden rounded-full bg-surface-border">
            <div className="h-full rounded-full bg-accent" style={{ width: `${memoryPercent}%` }} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <p className="text-gray-500">VRAM</p>
              <p className="font-medium text-gray-100">{formatMb(used)} / {formatMb(total)}</p>
            </div>
            <div>
              <p className="text-gray-500">Uso</p>
              <p className="font-medium text-gray-100">{gpu.utilization_gpu_percent ?? 0}%</p>
            </div>
            <div>
              <p className="text-gray-500">Temp.</p>
              <p className="font-medium text-gray-100">{gpu.temperature_c ?? "--"} C</p>
            </div>
            <div>
              <p className="text-gray-500">Tokens/s</p>
              <p className="font-medium text-gray-100">{metrics?.tokens_per_second || "--"}</p>
            </div>
          </div>
        </>
      )}

      <div className="mt-3 rounded-lg border border-surface-border/70 bg-surface px-2 py-2">
        <div className="mb-1 flex items-center gap-1.5 text-gray-400">
          <Cpu size={13} />
          Modelo
        </div>
        <select
          value={selectedModel}
          disabled={disabled || models.length === 0}
          onChange={(event) => onModelChange?.(event.target.value)}
          className="w-full rounded-md border border-surface-border bg-surface-elevated px-2 py-1.5 text-xs font-medium text-gray-100 outline-none focus:border-accent disabled:opacity-50"
          title={selectedModel || model?.name || ""}
        >
          <option value="">Selecione um modelo</option>
          {models.map((item) => (
            <option key={item.name} value={item.name}>
              {compactModel(item.name)}
            </option>
          ))}
        </select>
        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-gray-500">
          <Activity size={12} />
          <span>{model?.processor || "aguardando"}</span>
          {model?.size_vram_mb ? <span>· {formatMb(model.size_vram_mb)}</span> : null}
        </div>
      </div>
    </div>
  );
}
