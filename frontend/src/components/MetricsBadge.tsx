import { Gauge } from "lucide-react";
import type { MessageMetrics } from "../lib/metrics";
import { formatMetrics } from "../lib/metrics";

export function MetricsBadge({ metrics }: { metrics: MessageMetrics }) {
  if (!metrics || metrics.eval_count <= 0 || metrics.tokens_per_second <= 0) return null;
  return (
    <div className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-accent/30 bg-accent/10 px-2.5 py-1 text-xs text-accent">
      <Gauge size={12} />
      <span>{formatMetrics(metrics)}</span>
    </div>
  );
}
