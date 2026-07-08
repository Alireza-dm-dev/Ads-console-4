/**
 * Pure comparison logic for paid (Google Ads search terms) vs organic
 * (Search Console queries) performance.
 *
 * No fetching, no Prisma, no React — `compareSearchTermsAndQueries` is a
 * plain function from two arrays plus optional thresholds to a structured
 * result array, so it's easy to unit test and safe to reuse from a cron job,
 * a server action, or this module's eventual UI.
 */
import { normalizeQueryText } from "./normalize";
import type {
  ComparisonPriority,
  ComparisonThresholds,
  GoogleAdsSearchTermInput,
  OpportunityType,
  QueryComparisonResult,
  QueryMatchType,
  SearchConsoleQueryInput,
} from "./types";

/** Applied to any threshold the caller doesn't override. */
export const DEFAULT_COMPARISON_THRESHOLDS: ComparisonThresholds = {
  spendThreshold: 50,
  organicImpressionThreshold: 500,
  highCpcThreshold: 3,
  strongOrganicPosition: 3,
};

/**
 * The three shapes a comparison row can take, tagged so `classify` can
 * narrow safely instead of juggling two nullable fields.
 */
type ClassificationInput =
  | { kind: "paired"; term: GoogleAdsSearchTermInput; query: SearchConsoleQueryInput }
  | { kind: "paid-only"; term: GoogleAdsSearchTermInput }
  | { kind: "organic-only"; query: SearchConsoleQueryInput };

interface Classification {
  opportunityType: OpportunityType;
  priority: ComparisonPriority;
  recommendedAction: string;
  reason: string;
}

function formatCurrency(value: number): string {
  return `$${value.toFixed(2)}`;
}

/**
 * Applies the eight business rules in priority order. Rules 4/6/8 only fire
 * on paired rows, rule 5 only on paid-only rows, and rule 7 only on
 * organic-only rows — so within each `kind` the first matching rule wins,
 * falling back to the base paid/organic/both classification (rules 1-3) when
 * none of the stronger opportunity rules apply.
 */
function classify(input: ClassificationInput, thresholds: ComparisonThresholds): Classification {
  const { spendThreshold, organicImpressionThreshold, highCpcThreshold, strongOrganicPosition } = thresholds;

  if (input.kind === "paired") {
    const { term, query } = input;

    // Rule 4 — spending above threshold, zero conversions, while the organic query already has traffic.
    if (term.cost > spendThreshold && term.conversions === 0 && query.impressions > organicImpressionThreshold) {
      return {
        opportunityType: "paid_no_conversion_organic_has_traffic",
        priority: "high",
        recommendedAction: "Review paid search waste",
        reason: `Spent ${formatCurrency(term.cost)} on "${term.searchTerm}" with 0 conversions, while the matching organic query already draws ${query.impressions} impressions — likely wasted spend.`,
      };
    }

    // Rule 6 — paying a high CPC for a term whose organic ranking is mediocre (position 4-15).
    if (query.averagePosition >= 4 && query.averagePosition <= 15 && term.cpc > highCpcThreshold) {
      return {
        opportunityType: "paid_expensive_organic_weak",
        priority: "high",
        recommendedAction: "Check intent mismatch",
        reason: `Paying ${formatCurrency(term.cpc)} CPC on "${term.searchTerm}" while it ranks only at position ${query.averagePosition.toFixed(1)} organically — the keyword may not match page intent.`,
      };
    }

    // Rule 8 — organic ranking is already strong, yet paid spend on the same term is high.
    if (query.averagePosition <= strongOrganicPosition && term.cost > spendThreshold) {
      return {
        opportunityType: "organic_strong_paid_expensive",
        priority: "medium",
        recommendedAction: "Consider reducing paid spend",
        reason: `"${term.searchTerm}" already ranks at position ${query.averagePosition.toFixed(1)} organically, yet paid spend is ${formatCurrency(term.cost)} — that budget may be redundant.`,
      };
    }

    return {
      opportunityType: "both_paid_and_organic",
      priority: "low",
      recommendedAction: "Improve organic CTR",
      reason: `"${term.searchTerm}" appears in both paid and organic search with no major imbalance — look for incremental CTR gains.`,
    };
  }

  if (input.kind === "paid-only") {
    const { term } = input;

    // Rule 5 — the paid term converts but has no organic counterpart to fall back on.
    if (term.conversions > 0) {
      return {
        opportunityType: "paid_converting_no_organic",
        priority: "high",
        recommendedAction: "Create SEO content or landing page",
        reason: `"${term.searchTerm}" converts through paid search (${term.conversions} conversions) but has no organic presence to capture that demand for free.`,
      };
    }

    return {
      opportunityType: "paid_only",
      priority: "low",
      recommendedAction: "Continue monitoring performance",
      reason: `"${term.searchTerm}" only appears in Google Ads — no matching organic query was found.`,
    };
  }

  const { query } = input;

  // Rule 7 — the organic query already gets significant impressions with no paid coverage.
  if (query.impressions > organicImpressionThreshold) {
    return {
      opportunityType: "organic_high_impression_no_paid",
      priority: "medium",
      recommendedAction: "Add query to campaign test",
      reason: `"${query.query}" earns ${query.impressions} organic impressions with no matching paid campaign — worth testing in paid search.`,
    };
  }

  return {
    opportunityType: "organic_only",
    priority: "low",
    recommendedAction: "Monitor for paid campaign potential",
    reason: `"${query.query}" only appears in Search Console — no matching paid search term was found.`,
  };
}

/** Indexes rows by their normalized text, keeping the first row seen per key (stable, deterministic). */
function indexByNormalizedText<T>(rows: T[], getText: (row: T) => string): Map<string, T> {
  const index = new Map<string, T>();
  for (const row of rows) {
    const key = normalizeQueryText(getText(row));
    if (!index.has(key)) index.set(key, row);
  }
  return index;
}

interface BuildRowInput {
  id: string;
  term: GoogleAdsSearchTermInput | null;
  query: SearchConsoleQueryInput | null;
  normalizedSearchTerm: string | null;
  normalizedGscQuery: string | null;
  matchType: QueryMatchType;
  classification: Classification;
}

function buildRow({
  id,
  term,
  query,
  normalizedSearchTerm,
  normalizedGscQuery,
  matchType,
  classification,
}: BuildRowInput): QueryComparisonResult {
  return {
    id,
    searchTerm: term?.searchTerm ?? null,
    normalizedSearchTerm,
    gscQuery: query?.query ?? null,
    normalizedGscQuery,
    matchType,
    opportunityType: classification.opportunityType,
    priority: classification.priority,
    googleAdsCost: term?.cost ?? null,
    googleAdsClicks: term?.clicks ?? null,
    googleAdsImpressions: term?.impressions ?? null,
    googleAdsConversions: term?.conversions ?? null,
    googleAdsCtr: term?.ctr ?? null,
    googleAdsCpc: term?.cpc ?? null,
    gscClicks: query?.clicks ?? null,
    gscImpressions: query?.impressions ?? null,
    gscCtr: query?.ctr ?? null,
    gscAveragePosition: query?.averagePosition ?? null,
    recommendedAction: classification.recommendedAction,
    reason: classification.reason,
  };
}

/**
 * Compares Google Ads search terms against Search Console queries: normalizes
 * both sides, matches them on exact normalized text, and classifies every row
 * into one of the eight opportunity categories with a priority and a
 * marketer-facing recommended action.
 *
 * Pure and deterministic — same inputs always produce the same output, in the
 * same order: one row per search term (matched, or `paid_only`), followed by
 * one row per Search Console query that had no matching search term
 * (`organic_only` or a stronger organic opportunity).
 */
export function compareSearchTermsAndQueries(
  searchTerms: GoogleAdsSearchTermInput[],
  gscQueries: SearchConsoleQueryInput[],
  thresholds: Partial<ComparisonThresholds> = {}
): QueryComparisonResult[] {
  const config: ComparisonThresholds = { ...DEFAULT_COMPARISON_THRESHOLDS, ...thresholds };

  const gscByNormalizedQuery = indexByNormalizedText(gscQueries, (row) => row.query);
  const adsByNormalizedTerm = indexByNormalizedText(searchTerms, (row) => row.searchTerm);

  const results: QueryComparisonResult[] = [];
  let nextId = 0;
  const makeId = () => `qc-${++nextId}`;

  for (const term of searchTerms) {
    const normalizedSearchTerm = normalizeQueryText(term.searchTerm);
    const query = gscByNormalizedQuery.get(normalizedSearchTerm) ?? null;

    const classification = query
      ? classify({ kind: "paired", term, query }, config)
      : classify({ kind: "paid-only", term }, config);

    results.push(
      buildRow({
        id: makeId(),
        term,
        query,
        normalizedSearchTerm,
        normalizedGscQuery: query ? normalizeQueryText(query.query) : null,
        matchType: query ? "exact" : "none",
        classification,
      })
    );
  }

  for (const query of gscQueries) {
    const normalizedGscQuery = normalizeQueryText(query.query);
    if (adsByNormalizedTerm.has(normalizedGscQuery)) continue; // already emitted as a paired row above

    results.push(
      buildRow({
        id: makeId(),
        term: null,
        query,
        normalizedSearchTerm: null,
        normalizedGscQuery,
        matchType: "none",
        classification: classify({ kind: "organic-only", query }, config),
      })
    );
  }

  return results;
}
