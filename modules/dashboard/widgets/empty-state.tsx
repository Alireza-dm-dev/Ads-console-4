import { Inbox } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Shared "nothing to show yet" state for tables and sections. Used for both
 * genuinely-empty mock tables (e.g. no budget-limited campaigns right now)
 * and as the shape real queries will fall back to before any data exists.
 */
export function EmptyState({ message, className }: { message: string; className?: string }) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-2 rounded-2xl border border-dashed border-[var(--glass-border)]",
        "bg-[var(--glass-surface)] px-6 py-10 text-center",
        className,
      )}
    >
      <Inbox aria-hidden className="size-6 text-muted-foreground" />
      <p className="max-w-sm text-sm text-muted-foreground">{message}</p>
    </div>
  );
}
