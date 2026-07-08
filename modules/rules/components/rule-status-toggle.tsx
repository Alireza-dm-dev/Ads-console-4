"use client";

import { useTransition } from "react";
import { cn } from "@/lib/utils";
import type { Rule } from "@/modules/rules";

interface RuleStatusToggleProps {
  rule: Rule;
  onToggle: (id: string) => Promise<void>;
}

/** Per-row active/inactive switch. Flips the rule via the server action prop, then waits for the page to revalidate. */
export function RuleStatusToggle({ rule, onToggle }: RuleStatusToggleProps) {
  const [isPending, startTransition] = useTransition();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={rule.isActive}
      aria-label={`${rule.isActive ? "Deactivate" : "Activate"} "${rule.name}"`}
      disabled={isPending}
      onClick={() => startTransition(() => onToggle(rule.id))}
      className="group/toggle inline-flex items-center gap-2 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50"
    >
      <span
        aria-hidden
        className={cn(
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors",
          rule.isActive ? "border-primary/30 bg-primary/70" : "border-border bg-muted"
        )}
      >
        <span
          className={cn(
            "inline-block size-3.5 translate-x-0.5 rounded-full bg-background shadow-sm transition-transform",
            rule.isActive && "translate-x-[18px]"
          )}
        />
      </span>
      <span className={cn("text-xs font-medium", rule.isActive ? "text-foreground" : "text-muted-foreground")}>
        {isPending ? "Updating…" : rule.isActive ? "Active" : "Inactive"}
      </span>
    </button>
  );
}
