/**
 * Metric Definition Registry — single source of truth for how each dashboard
 * metric is sourced, aggregated, and formatted.
 *
 * Every metric card on the dashboard MUST reference a definition from this
 * registry. No ad-hoc aggregation logic should exist outside this file.
 *
 * Aggregation semantics:
 * - "sum": additive metric — SUM across all rows in the date range
 * - "avg_daily": average of per-day values — for non-additive metrics where
 *   daily values can't be summed (e.g., users are deduplicated per day but
 *   not across days). This matches GA4's own "Average" display mode.
 * - "derived": computed from other aggregated metrics (e.g. CTR = clicks/impressions)
 */

export type MetricSource = "ga4" | "search_console" | "google_ads";

export type AggregationMethod =
  | "sum"
  | "avg_daily"
  | "derived"
  | "range_total";

export type MetricScope =
  | "property_day"
  | "entity_day"
  | "campaign_day"
  | "property_total";

export interface MetricDefinition {
  id: string;
  label: string;
  source: MetricSource;
  aggregation: AggregationMethod;
  scope: MetricScope;
  field: string;
  format: "number" | "currency" | "percent";
  derivedFrom?: { numerator: string; denominator: string };
  note?: string;
}

/**
 * GA4 metrics — sourced from `ga4_property_day` MetricSnapshot rows.
 * Each row is one property's daily total (users deduplicated within that day
 * by the GA4 API). Users cannot be summed across days (a user visiting on
 * day 1 and day 2 would be double-counted). We use avg_daily to show the
 * representative daily user level for the selected period.
 */
export const GA4_METRICS: MetricDefinition[] = [
  {
    id: "ga4Users",
    label: "Avg. daily users",
    source: "ga4",
    aggregation: "avg_daily",
    scope: "property_day",
    field: "users",
    format: "number",
    note: "Average of daily totalUsers — non-additive metric; true unique users requires a separate API call without date dimension",
  },
  {
    id: "sessions",
    label: "Sessions",
    source: "ga4",
    aggregation: "sum",
    scope: "property_day",
    field: "sessions",
    format: "number",
  },
  {
    id: "engagedSessions",
    label: "Engaged sessions",
    source: "ga4",
    aggregation: "sum",
    scope: "property_day",
    field: "engagedSessions",
    format: "number",
  },
  {
    id: "keyEvents",
    label: "Key events",
    source: "ga4",
    aggregation: "sum",
    scope: "property_day",
    field: "conversions",
    format: "number",
  },
];

/**
 * GA4 range-total metrics — sourced from `ga4_property_total` MetricSnapshot rows.
 * These are fetched from the GA4 Data API WITHOUT a date dimension, so GA4
 * deduplicates users across the entire date range. Stored once per sync per
 * lookback period (7/30/90 days).
 */
export const GA4_RANGE_TOTAL_METRICS: MetricDefinition[] = [
  {
    id: "activeUsers",
    label: "Active users",
    source: "ga4",
    aggregation: "range_total",
    scope: "property_total",
    field: "users",
    format: "number",
    note: "GA4 activeUsers for the full date range — requires a dimension-less API call to deduplicate across days",
  },
  {
    id: "newUsers",
    label: "New users",
    source: "ga4",
    aggregation: "range_total",
    scope: "property_total",
    field: "newUsers",
    format: "number",
    note: "GA4 newUsers for the full date range — stored in metadata",
  },
  {
    id: "engagementRate",
    label: "Engagement rate",
    source: "ga4",
    aggregation: "range_total",
    scope: "property_total",
    field: "engagementRate",
    format: "percent",
    note: "GA4 engagementRate for the full date range — stored in metadata",
  },
];

/**
 * Search Console metrics — sourced from `search_console_query_page` rows.
 * Each row is one (date, query, page) combination. Summing clicks/impressions
 * across all rows gives the property-level total for that date range.
 *
 * Note: SC API defaults to `type: "web"` — totals exclude Discover/News.
 * The SC web UI includes all types, so dashboard totals may appear lower
 * than the SC UI. This is correct API behavior, not under-counting.
 */
export const SEARCH_CONSOLE_METRICS: MetricDefinition[] = [
  {
    id: "organicClicks",
    label: "Organic clicks",
    source: "search_console",
    aggregation: "sum",
    scope: "entity_day",
    field: "clicks",
    format: "number",
    note: "Sum of query×page clicks — equals property total for web search type",
  },
  {
    id: "organicImpressions",
    label: "Organic impressions",
    source: "search_console",
    aggregation: "sum",
    scope: "entity_day",
    field: "impressions",
    format: "number",
  },
  {
    id: "organicCtr",
    label: "Organic CTR",
    source: "search_console",
    aggregation: "derived",
    scope: "entity_day",
    field: "ctr",
    format: "percent",
    derivedFrom: { numerator: "clicks", denominator: "impressions" },
  },
];

/**
 * Google Ads metrics — sourced from `google_ads_campaign` rows.
 * Each row is one (date, campaign) combination. All metrics are fully
 * additive — no deduplication concerns.
 */
export const GOOGLE_ADS_METRICS: MetricDefinition[] = [
  {
    id: "spend",
    label: "Spend",
    source: "google_ads",
    aggregation: "sum",
    scope: "campaign_day",
    field: "cost",
    format: "currency",
  },
  {
    id: "conversions",
    label: "Conversions",
    source: "google_ads",
    aggregation: "sum",
    scope: "campaign_day",
    field: "conversions",
    format: "number",
  },
  {
    id: "clicks",
    label: "Clicks",
    source: "google_ads",
    aggregation: "sum",
    scope: "campaign_day",
    field: "clicks",
    format: "number",
  },
  {
    id: "impressions",
    label: "Impressions",
    source: "google_ads",
    aggregation: "sum",
    scope: "campaign_day",
    field: "impressions",
    format: "number",
  },
  {
    id: "costPerConversion",
    label: "Cost per conversion",
    source: "google_ads",
    aggregation: "derived",
    scope: "campaign_day",
    field: "cpa",
    format: "currency",
    derivedFrom: { numerator: "cost", denominator: "conversions" },
  },
  {
    id: "conversionRate",
    label: "Conversion rate",
    source: "google_ads",
    aggregation: "derived",
    scope: "campaign_day",
    field: "conversionRate",
    format: "percent",
    derivedFrom: { numerator: "conversions", denominator: "clicks" },
  },
  {
    id: "ctr",
    label: "CTR",
    source: "google_ads",
    aggregation: "derived",
    scope: "campaign_day",
    field: "ctr",
    format: "percent",
    derivedFrom: { numerator: "clicks", denominator: "impressions" },
  },
];

export const ALL_METRIC_DEFINITIONS: MetricDefinition[] = [
  ...GA4_METRICS,
  ...GA4_RANGE_TOTAL_METRICS,
  ...SEARCH_CONSOLE_METRICS,
  ...GOOGLE_ADS_METRICS,
];

export function getMetricDefinition(id: string): MetricDefinition | undefined {
  return ALL_METRIC_DEFINITIONS.find((m) => m.id === id);
}
