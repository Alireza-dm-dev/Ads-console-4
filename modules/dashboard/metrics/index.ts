/**
 * Shared metric presentation helpers used across dashboard widgets.
 *
 * Mock data already arrives pre-formatted (e.g. `change: "+6.2%"`), so these
 * helpers focus on deriving *presentation* from that data — which way an
 * arrow should point, what a trend state means in plain language — rather
 * than recomputing numbers. Centralizing this keeps `MetricCard` (and any
 * future metric-driven widget) from each re-deriving the same thing slightly
 * differently.
 */

export { GA4_METRICS, SEARCH_CONSOLE_METRICS, GOOGLE_ADS_METRICS, ALL_METRIC_DEFINITIONS, getMetricDefinition } from "./definitions";
export type { MetricDefinition, MetricSource, AggregationMethod, MetricScope } from "./definitions";

import type { TrendState } from "../mock-data";

export type ChangeDirection = "up" | "down" | "flat";

/** Reads the sign of a formatted change string like "+6.2%" or "-0.3 pts". */
export function getChangeDirection(change: string): ChangeDirection {
  const trimmed = change.trim();
  if (trimmed.startsWith("-")) return "down";
  if (trimmed.startsWith("+")) return "up";
  return "flat";
}

export interface TrendStateMeta {
  label: string;
  textClassName: string;
}

/**
 * Plain-language label + text color class for each semantic trend state —
 * the pairing `TrendIndicator` renders alongside its arrow icon so color is
 * never the only signal for a positive/negative/neutral state.
 */
export const trendStateMeta: Record<TrendState, TrendStateMeta> = {
  positive: { label: "Positive trend", textClassName: "text-[var(--trend-positive)]" },
  negative: { label: "Needs attention", textClassName: "text-[var(--trend-negative)]" },
  neutral: { label: "Steady", textClassName: "text-[var(--trend-neutral)]" },
};
