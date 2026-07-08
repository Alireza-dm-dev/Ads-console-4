/**
 * Shared types for the query-comparison module.
 *
 * Pure data shapes for comparing Google Ads search-term performance against
 * Search Console query performance — no fetching, no persistence. The eight
 * `OpportunityType` values mirror `QueryComparisonCategory` in
 * `prisma/schema.prisma` (UPPER_SNAKE_CASE there, lower_snake_case here —
 * the same convention split as `RuleDataSource` vs `RuleDataSourceType`).
 */

/** One row of Google Ads search-term performance, as the integration would surface it. */
export interface GoogleAdsSearchTermInput {
  searchTerm: string;
  cost: number;
  clicks: number;
  impressions: number;
  conversions: number;
  ctr: number;
  cpc: number;
}

/** One row of Search Console query performance, as the integration would surface it. */
export interface SearchConsoleQueryInput {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  averagePosition: number;
}

/** How a search term and a query were paired — exact normalized match, or no match found. */
export type QueryMatchType = "exact" | "none";

/** The eight opportunity categories a comparison row can be classified into. */
export type OpportunityType =
  | "paid_only"
  | "organic_only"
  | "both_paid_and_organic"
  | "paid_expensive_organic_weak"
  | "organic_strong_paid_expensive"
  | "organic_high_impression_no_paid"
  | "paid_converting_no_organic"
  | "paid_no_conversion_organic_has_traffic";

/** Marketer-facing urgency — drives sort order and emphasis in the eventual table/UI. */
export type ComparisonPriority = "low" | "medium" | "high";

/**
 * Tunable thresholds the business rules compare metrics against. All four
 * are required here (this is the *resolved* config); callers may pass a
 * partial object to `compareSearchTermsAndQueries` and have the rest filled
 * in from `DEFAULT_COMPARISON_THRESHOLDS`.
 */
export interface ComparisonThresholds {
  /** Ads cost above which a zero-conversion term counts as wasted spend. */
  spendThreshold: number;
  /** GSC impressions above which organic visibility counts as significant traffic. */
  organicImpressionThreshold: number;
  /** Ads CPC above which a term counts as "expensive" for the weak-organic rule. */
  highCpcThreshold: number;
  /** GSC average position at or better than this counts as "strong" organic ranking. */
  strongOrganicPosition: number;
}

/** One structured comparison row — the data this module's UI/table will eventually render and persist as `QueryComparison`. */
export interface QueryComparisonResult {
  id: string;

  searchTerm: string | null;
  normalizedSearchTerm: string | null;
  gscQuery: string | null;
  normalizedGscQuery: string | null;

  matchType: QueryMatchType;
  opportunityType: OpportunityType;
  priority: ComparisonPriority;

  googleAdsCost: number | null;
  googleAdsClicks: number | null;
  googleAdsImpressions: number | null;
  googleAdsConversions: number | null;
  googleAdsCtr: number | null;
  googleAdsCpc: number | null;

  gscClicks: number | null;
  gscImpressions: number | null;
  gscCtr: number | null;
  gscAveragePosition: number | null;

  recommendedAction: string;
  reason: string;
}
