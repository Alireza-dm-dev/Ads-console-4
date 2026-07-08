/**
 * Shared types for the insights module.
 *
 * Mirrors the eventual `Insight` database table and the structured object
 * shape the roadmap specifies an insight generation function should return:
 * title, explanation, severity, recommended action, and related metrics.
 */

export type InsightType =
  | "performance_warning"
  | "seo_opportunity"
  | "paid_search_waste"
  | "landing_page_issue"
  | "content_opportunity"
  | "tracking_issue"
  | "budget_suggestion";

export type InsightSeverity = "info" | "warning" | "critical";

/** Mirrors the Prisma `InsightStatus` enum (lowercase, like `InsightType`/`InsightSeverity`). */
export type InsightStatus = "new" | "acknowledged" | "resolved" | "dismissed";

export interface InsightSummary {
  id: string;
  type: InsightType;
  title: string;
  explanation: string;
  severity: InsightSeverity;
  recommendedAction: string;
  relatedMetrics: string[];
}

/** Date-range filter presets for the insights list — `"all"` means no date filtering. */
export type InsightDateRangeFilter = "all" | "last_7_days" | "last_30_days" | "last_90_days";

/** Selected filter values for the insights list. `"all"` means that dimension is unfiltered. */
export interface InsightFilterState {
  type: InsightType | "all";
  severity: InsightSeverity | "all";
  status: InsightStatus | "all";
  dateRange: InsightDateRangeFilter;
}

/** Summary returned by `createInsightsFromTriggeredRulesAction` — counts only, no row data. */
export interface CreateInsightsFromTriggeredRulesResult {
  createdCount: number;
  skippedCount: number;
  totalTriggered: number;
}

/**
 * One triggered entity within a grouped insight card.
 * Produced by `getGroupedInsightsByBrand` and rendered in the entity detail
 * list inside `InsightCard`.
 */
export interface InsightEntityDetail {
  /** ID of the individual `Insight` DB row this entity came from. */
  id: string;
  /** The entity that triggered the rule — e.g. a landing page, query, or campaign name. */
  entityName: string | null;
  /** The metric that crossed the threshold for this entity. */
  metric: string | null;
  /** The observed metric value, from `Insight.sourceData.actualValue`. */
  actualValue: number | null;
  /** The rule's threshold value, from `Insight.sourceData.thresholdValue`. */
  thresholdValue: number | null;
  /** The comparison operator used, from `Insight.sourceData.comparisonOperator`. */
  comparisonOperator: string | null;
  /** The snapshot date this entity was evaluated against, from `Insight.sourceData.date`. */
  date: string | null;
}
