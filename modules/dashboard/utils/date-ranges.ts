import type { TrendState } from "../mock-data";

export interface DateRange {
  gte: Date;
  lte: Date;
}

export interface ComparisonDateRanges {
  current: DateRange;
  previous: DateRange;
}

export function getComparisonDateRanges(rangeDays: number): ComparisonDateRanges {
  const now = new Date();
  const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  const currentStart = new Date(Date.UTC(
    yesterday.getUTCFullYear(), yesterday.getUTCMonth(), yesterday.getUTCDate() - (rangeDays - 1),
  ));

  const current: DateRange = { gte: currentStart, lte: yesterday };

  const previousEnd = new Date(currentStart.getTime() - 86_400_000);
  const previousStart = new Date(Date.UTC(
    previousEnd.getUTCFullYear(), previousEnd.getUTCMonth(), previousEnd.getUTCDate() - (rangeDays - 1),
  ));

  const previous: DateRange = { gte: previousStart, lte: previousEnd };

  return { current, previous };
}

const LOWER_IS_BETTER = new Set(["spend", "costPerConversion"]);

export function pctChange(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return ((current - previous) / previous) * 100;
}

export function formatChange(pct: number): string {
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}%`;
}

export function computeTrend(metricId: string, pct: number): TrendState {
  if (Math.abs(pct) < 0.5) return "neutral";
  const isUp = pct > 0;
  if (LOWER_IS_BETTER.has(metricId)) {
    return isUp ? "negative" : "positive";
  }
  return isUp ? "positive" : "negative";
}
