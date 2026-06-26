import { ChevronDown, Cpu } from "lucide-react";
import type { ModelInfo } from "../api/client";

interface ModelSelectorProps {
  models: ModelInfo[];
  value: string;
  onChange: (model: string) => void;
  disabled?: boolean;
}

export function ModelSelector({ models, value, onChange, disabled }: ModelSelectorProps) {
  return (
    <div className="relative flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
      <Cpu size={16} className="hidden shrink-0 text-gray-400 sm:block" />
      <select
        value={value}
        disabled={disabled || models.length === 0}
        onChange={(e) => onChange(e.target.value)}
        className="w-full min-w-0 max-w-full appearance-none truncate rounded-lg border border-surface-border bg-surface-elevated py-2 pl-3 pr-8 text-sm outline-none focus:border-accent disabled:opacity-50 sm:max-w-xs"
      >
        <option value="">Selecione um modelo</option>
        {models.map((model) => (
          <option key={model.name} value={model.name}>
            {model.name}
            {!model.supports_tools ? " (sem tools)" : ""}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute right-2 text-gray-400" />
    </div>
  );
}
