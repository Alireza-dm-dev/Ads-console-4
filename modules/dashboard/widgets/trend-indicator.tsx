import { Minus, TrendingDown, TrendingUp } from "lucide-react";

import { cn } from "@/lib/utils";
import { getChangeDirection, trendStateMeta } from "../metrics";
import type { TrendState } from "../mock-data";

const directionIcon = {
  up: TrendingUp,
  down: TrendingDown,
  flat: Minus,
} as const;

/**
 * Renders a signed change alongside a directional arrow and a semantic
 * positive/negative/neutral color + label. The three signals (icon, text,
 * color) always agree, so the state never depends on color alone — direction
 * comes from the change's sign, meaning comes from `trend`, and both are
 * also spelled out for assistive tech via `trendStateMeta[trend].label`.
 */
export function TrendIndicator({
  trend,
  change,
  className,
}: {
  trend: TrendState;
  change: string;
  className?: string;
}) {
  const direction = getChangeDirection(change);
  const Icon = directionIcon[direction];
  const meta = trendStateMeta[trend];

  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm font-medium", meta.textClassName, className)}>
      <Icon aria-hidden className="size-4" />
      <span>{change}</span>
      <span className="sr-only"> — {meta.label}</span>
    </span>
  );
}
