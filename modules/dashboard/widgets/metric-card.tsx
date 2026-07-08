import { cn } from "@/lib/utils";
import type { MetricCardData } from "../mock-data";
import { SourceBadge } from "./source-badge";
import { TrendIndicator } from "./trend-indicator";

export type DataStatus = "live" | "demo" | "no-data";

const statusStyles: Record<DataStatus, { label: string; className: string }> = {
  live: {
    label: "Live",
    className: "border-emerald-500/20 bg-emerald-500/10 text-emerald-400",
  },
  demo: {
    label: "Demo",
    className: "border-border bg-muted/40 text-muted-foreground",
  },
  "no-data": {
    label: "No data",
    className: "border-amber-500/20 bg-amber-500/10 text-amber-400",
  },
};

/**
 * One "first glance" metric tile: title, big value, change/trend, helper
 * label, and source badge. The value is set in the monospace font — a small,
 * deliberate typographic cue that this is a data readout, not prose.
 *
 * `dataStatus` controls the small Live / Demo / No data chip that tells the
 * user at a glance whether the value came from a real sync, a layout preview,
 * or a connected integration with no rows yet.
 */
export function MetricCard({
  data,
  dataStatus,
}: {
  data: MetricCardData;
  dataStatus?: DataStatus;
}) {
  const status = dataStatus ? statusStyles[dataStatus] : null;

  return (
    <article className="flex h-full flex-col gap-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface-strong)] p-4 shadow-[0_16px_40px_-20px_var(--glass-shadow)] backdrop-blur-xl ring-1 ring-inset ring-[var(--glass-highlight)]/40 transition-colors hover:border-[var(--glass-highlight)]">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-medium text-muted-foreground">{data.title}</h3>
        <div className="flex flex-col items-end gap-1">
          <SourceBadge source={data.source} />
          {status && (
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                status.className,
              )}
            >
              {status.label}
            </span>
          )}
        </div>
      </div>

      <p className="font-mono text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{data.value}</p>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <TrendIndicator trend={data.trend} change={data.change} />
        <span className="text-xs text-muted-foreground">{data.helperLabel}</span>
      </div>
    </article>
  );
}
