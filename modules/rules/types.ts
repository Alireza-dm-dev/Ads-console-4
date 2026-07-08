import type {
  ComparisonOperator,
  DateRangePreset,
  Priority,
  RuleDataSourceType,
} from "@/lib/generated/prisma/client";

// ---------------------------------------------------------------------------
// Re-export the DB model for consumers that need the raw Prisma type
// ---------------------------------------------------------------------------

export type { Rule } from "@/lib/generated/prisma/client";

// ---------------------------------------------------------------------------
// V3 rule engine types — multi-source, percent-change-based evaluation
// ---------------------------------------------------------------------------

export type RuleSource = "GA4" | "GOOGLE_ADS" | "SEARCH_CONSOLE";

export type RuleTier = "CRITICAL" | "GROWTH" | "DIAGNOSTIC";

export type RuleSeverity = "low" | "medium" | "high" | "critical";

export type ConditionOperator = ">" | "<" | ">=" | "<=" | "≈";

export type ConditionBaseline = "previous_period" | "campaign_average";

export type RulePeriod = 7 | 30 | 90;

export const ALL_METRICS = [
  "spend",
  "clicks",
  "impressions",
  "conversions",
  "cpa",
  "ctr",
  "cpc",
  "sessions",
  "users",
  "engagedSessions",
  "engagementRate",
  "keyEvents",
  "landing_page_sessions",
  "organic_clicks",
  "averagePosition",
  "position",
] as const;

export type MetricType = (typeof ALL_METRICS)[number];

export const METRICS_BY_SOURCE: Record<RuleSource, MetricType[]> = {
  GOOGLE_ADS: ["spend", "clicks", "impressions", "conversions", "cpa", "ctr", "cpc"],
  GA4: ["sessions", "users", "engagedSessions", "engagementRate", "keyEvents", "conversions", "landing_page_sessions"],
  SEARCH_CONSOLE: ["organic_clicks", "impressions", "ctr", "averagePosition"],
};

export const SOURCE_LABELS: Record<RuleSource, string> = {
  GA4: "GA4",
  GOOGLE_ADS: "Google Ads",
  SEARCH_CONSOLE: "Search Console",
};

export const METRIC_LABELS: Record<MetricType, string> = {
  spend: "Spend",
  clicks: "Clicks",
  impressions: "Impressions",
  conversions: "Conversions",
  cpa: "CPA",
  ctr: "CTR",
  cpc: "CPC",
  sessions: "Sessions",
  users: "Users",
  engagedSessions: "Engaged sessions",
  engagementRate: "Engagement rate",
  keyEvents: "Key events",
  landing_page_sessions: "Landing page sessions",
  organic_clicks: "Organic clicks",
  averagePosition: "Avg. position",
  position: "Position",
};

export const TIER_LABELS: Record<RuleTier, string> = {
  CRITICAL: "Critical",
  GROWTH: "Growth",
  DIAGNOSTIC: "Diagnostic",
};

export const SEVERITY_LABELS: Record<RuleSeverity, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
};

export const OPERATOR_LABELS: Record<ConditionOperator, string> = {
  ">": "increases more than",
  "<": "decreases more than",
  ">=": "is at least",
  "<=": "is at most",
  "≈": "stays within",
};

export const AGGREGATION_METHOD: Record<string, "sum" | "avg"> = {
  spend: "sum",
  cost: "sum",
  clicks: "sum",
  organic_clicks: "sum",
  impressions: "sum",
  conversions: "sum",
  sessions: "sum",
  users: "sum",
  engagedSessions: "sum",
  keyEvents: "sum",
  landing_page_sessions: "sum",
  ctr: "avg",
  cpc: "avg",
  cpa: "avg",
  engagementRate: "avg",
  averagePosition: "avg",
  position: "avg",
};

// ---------------------------------------------------------------------------
// Condition — explicit numeric threshold
// ---------------------------------------------------------------------------

export interface RuleCondition {
  metric: MetricType;
  operator: ConditionOperator;
  /** Percent-change threshold value. E.g. 5 means 5%. */
  value: number;
  baseline: ConditionBaseline;
}

// ---------------------------------------------------------------------------
// V3 config stored in Rule.config JSON column
// ---------------------------------------------------------------------------

export interface RuleConfigV3 {
  version: 3;
  tier: RuleTier;
  severity: RuleSeverity;
  sources: RuleSource[];
  periods: RulePeriod[];
  conditions: RuleCondition[];
}

export function isRuleConfigV3(config: unknown): config is RuleConfigV3 {
  return (
    typeof config === "object" &&
    config !== null &&
    !Array.isArray(config) &&
    (config as Record<string, unknown>).version === 3
  );
}

// ---------------------------------------------------------------------------
// Rule input — what the UI sends to create/update a rule
// ---------------------------------------------------------------------------

export interface RuleInput {
  name: string;
  description?: string | null;
  insightLabel: string;
  isActive?: boolean;
  config: RuleConfigV3;
}

// ---------------------------------------------------------------------------
// Rule evaluation result
// ---------------------------------------------------------------------------

export interface MetricChangeDetail {
  metric: MetricType;
  source: RuleSource;
  currentValue: number;
  previousValue: number;
  percentChange: number;
  threshold: number;
  operator: ConditionOperator;
  baseline: ConditionBaseline;
  passed: boolean;
}

export interface RuleResult {
  ruleId: string;
  ruleName: string;
  insightLabel: string;
  triggered: boolean;
  tier: RuleTier;
  severity: RuleSeverity;
  period: RulePeriod;
  sources: RuleSource[];
  explanation: string;
  recommendation: string;
  metricsUsed: MetricChangeDetail[];
}

// ---------------------------------------------------------------------------
// Mapping helpers — V3 config ↔ DB columns
// ---------------------------------------------------------------------------

const SOURCE_TO_DB: Record<RuleSource, RuleDataSourceType> = {
  GOOGLE_ADS: "GOOGLE_ADS_CAMPAIGNS",
  GA4: "GA4_SESSIONS",
  SEARCH_CONSOLE: "SEARCH_CONSOLE_QUERIES",
};

const OPERATOR_TO_DB: Record<ConditionOperator, ComparisonOperator> = {
  ">": "GREATER_THAN",
  "<": "LESS_THAN",
  ">=": "GREATER_THAN_OR_EQUAL",
  "<=": "LESS_THAN_OR_EQUAL",
  "≈": "LESS_THAN_OR_EQUAL",
};

const SEVERITY_TO_PRIORITY: Record<RuleSeverity, Priority> = {
  low: "LOW",
  medium: "MEDIUM",
  high: "HIGH",
  critical: "HIGH",
};

const PERIOD_TO_PRESET: Record<RulePeriod, DateRangePreset> = {
  7: "LAST_7_DAYS",
  30: "LAST_28_DAYS",
  90: "LAST_90_DAYS",
};

export function v3ConfigToDbColumns(config: RuleConfigV3) {
  const firstCondition = config.conditions[0];
  return {
    dataSourceType: SOURCE_TO_DB[config.sources[0]],
    metric: firstCondition?.metric ?? "clicks",
    comparisonOperator: OPERATOR_TO_DB[firstCondition?.operator ?? ">"],
    thresholdValue: firstCondition?.value ?? 0,
    dateRangePreset: PERIOD_TO_PRESET[config.periods[0] ?? 30],
    priority: SEVERITY_TO_PRIORITY[config.severity],
  };
}

// ---------------------------------------------------------------------------
// Metric-to-snapshot-column mapping
// ---------------------------------------------------------------------------

export const METRIC_TO_SNAPSHOT_COLUMN: Record<MetricType, string> = {
  spend: "cost",
  clicks: "clicks",
  impressions: "impressions",
  conversions: "conversions",
  cpa: "cpa",
  ctr: "ctr",
  cpc: "cpc",
  sessions: "sessions",
  users: "users",
  engagedSessions: "engagedSessions",
  engagementRate: "engagedSessions",
  keyEvents: "keyEvents",
  landing_page_sessions: "sessions",
  organic_clicks: "clicks",
  averagePosition: "averagePosition",
  position: "averagePosition",
};

export const SOURCE_ENTITY_TYPES: Record<RuleSource, string[]> = {
  GOOGLE_ADS: ["google_ads_campaign", "google_ads_search_term"],
  GA4: ["ga4_landing_page_channel", "ga4_session"],
  SEARCH_CONSOLE: ["search_console_query_page"],
};
