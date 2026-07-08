import { cn } from "@/lib/utils";
import type { WidgetSource } from "../types";

/**
 * Tint + glow classes per data source — the single place that maps a
 * platform to its neon accent, so badges, icons, and glows stay consistent
 * wherever a source is shown.
 */
const sourceTintClassName: Record<WidgetSource, string> = {
  "Google Ads": "bg-[var(--tint-google-ads)] shadow-[0_0_8px_1px_var(--tint-google-ads)]",
  GA4: "bg-[var(--tint-ga4)] shadow-[0_0_8px_1px_var(--tint-ga4)]",
  "Search Console": "bg-[var(--tint-search-console)] shadow-[0_0_8px_1px_var(--tint-search-console)]",
  AI: "bg-[var(--tint-ai)] shadow-[0_0_8px_1px_var(--tint-ai)]",
};

export function SourceBadge({ source, className }: { source: WidgetSource; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface)]",
        "px-2.5 py-1 text-xs font-medium text-foreground/80 backdrop-blur-sm",
        className,
      )}
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", sourceTintClassName[source])} />
      {source}
    </span>
  );
}
