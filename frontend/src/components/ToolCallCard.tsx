import { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, Wrench } from "lucide-react";

interface ToolCallCardProps {
  name: string;
  arguments?: Record<string, unknown>;
  result?: string;
  status: "running" | "done";
}

export function ToolCallCard({ name, arguments: args, result, status }: ToolCallCardProps) {
  const [open, setOpen] = useState(true);

  return (
    <div className="my-2 rounded-lg border border-amber-500/30 bg-amber-500/5">
      <button
        onClick={() => setOpen(!open)}
        className="flex min-h-[44px] w-full items-center gap-2 px-3 py-2 text-left text-sm text-amber-200 sm:min-h-0"
      >
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <Wrench size={14} />
        <span className="font-medium">{name}</span>
        <span className="ml-auto text-xs text-amber-300/70">
          {status === "running" ? "executando..." : "concluído"}
        </span>
      </button>
      {open && (
        <div className="space-y-2 border-t border-amber-500/20 px-3 py-2 text-xs font-mono">
          {args && Object.keys(args).length > 0 && (
            <div>
              <p className="mb-1 text-gray-400">Argumentos</p>
              <pre className="overflow-x-auto rounded bg-surface p-2 text-gray-300">
                {JSON.stringify(args, null, 2)}
              </pre>
            </div>
          )}
          {result !== undefined && (
            <div>
              <p className="mb-1 text-gray-400">Resultado</p>
              <pre className="max-h-48 overflow-auto rounded bg-surface p-2 text-gray-300 whitespace-pre-wrap">
                {result}
              </pre>
            </div>
          )}
          {status === "running" && (
            <div className="flex items-center gap-2 text-amber-300/80">
              <AlertTriangle size={12} />
              Aguardando execução...
            </div>
          )}
        </div>
      )}
    </div>
  );
}
