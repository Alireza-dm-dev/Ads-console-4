/**
 * Read-only data layer for the insights module — the contract behind the
 * eventual `/insights` page loading real `Insight` rows. Talks to Postgres
 * through the shared `prisma` client; no AI calls, no insight generation
 * (`opportunity-detection`/`trend-detection`/`ai-analysis`), and no write
 * operations here (those are later roadmap stages — see
 * `modules/insights/README.md`).
 *
 * These are plain async functions, not Server Actions (`"use server"`):
 * call them from Server Components or Route Handlers, mirroring the shape of
 * `modules/rules/actions.ts` and `modules/integrations/actions.ts`.
 */
import { prisma } from "@/lib/prisma";
import { getActiveBrandId } from "@/lib/brand";
import type { InsightCategory, InsightSeverity, InsightStatus, Prisma } from "@/lib/generated/prisma/client";
import { evaluateRulesPreviewAction } from "@/modules/rules/evaluation";
import type { RuleResult, RuleSeverity, RuleSource } from "@/modules/rules/types";
import type { CreateInsightsFromTriggeredRulesResult, InsightEntityDetail } from "./types";

/**
 * Resolves the active user. There's no auth/session layer yet — the schema
 * models a single-operator MVP and the seed script creates exactly one user
 * — so the first user row stands in for "the current user" until real auth
 * lands. Swap this for a session lookup at that point.
 *
 * Mirrors the placeholder of the same name in `modules/rules/actions.ts` and
 * `modules/integrations/actions.ts`, kept local to this module for now rather
 * than shared.
 */
async function getCurrentUserId(): Promise<string> {
  const user = await prisma.user.findFirstOrThrow();
  return user.id;
}

const DEFAULT_LIMIT = 50;

export interface GetInsightsByBrandParams {
  severity?: InsightSeverity;
  category?: InsightCategory;
  status?: InsightStatus;
  /** Defaults to 50. */
  limit?: number;
}

/**
 * Selects only the safe, list-view fields off an `Insight` row. Deliberately
 * excludes `sourceData` — the internal summarized metrics the insight was
 * derived from — which a future detail-view query can add if/when the UI
 * needs it.
 */
const insightListSelect = {
  id: true,
  title: true,
  description: true,
  severity: true,
  category: true,
  status: true,
  recommendedAction: true,
  relatedMetric: true,
  relatedEntity: true,
  createdAt: true,
  updatedAt: true,
  ruleId: true,
} as const;

export type InsightListItem = {
  id: string;
  title: string;
  description: string;
  severity: InsightSeverity;
  category: InsightCategory;
  status: InsightStatus;
  recommendedAction: string;
  relatedMetric: string | null;
  relatedEntity: string | null;
  createdAt: Date;
  updatedAt: Date;
  ruleId: string | null;
};

/**
 * Lists `Insight` rows for the current user's active brand, newest first.
 *
 * `getActiveBrandId` (from `@/lib/brand`) reads the `__Host-active-brand`
 * cookie set by the sidebar's brand switcher, falling back to the user's
 * first active brand — the same resolution `app/(app)/layout.tsx` uses.
 *
 * `severity` / `category` / `status` filters are applied only when provided;
 * `limit` defaults to {@link DEFAULT_LIMIT}. Read-only — no insight
 * generation, AI calls, or writes happen here.
 */
export async function getInsightsByBrand(params: GetInsightsByBrandParams = {}): Promise<InsightListItem[]> {
  const userId = await getCurrentUserId();
  const brandId = await getActiveBrandId(userId);

  return prisma.insight.findMany({
    where: {
      userId,
      brandId,
      ...(params.severity ? { severity: params.severity } : {}),
      ...(params.category ? { category: params.category } : {}),
      ...(params.status ? { status: params.status } : {}),
    },
    select: insightListSelect,
    orderBy: { createdAt: "desc" },
    take: params.limit ?? DEFAULT_LIMIT,
  });
}

// ---------------------------------------------------------------------------
// Grouped insights — one group per rule, entities listed inside each group.
// ---------------------------------------------------------------------------

/**
 * Select used by the grouped query only. Adds `sourceData` on top of the
 * standard list select so we can extract per-entity metric values.
 */
const insightGroupedSelect = {
  id: true,
  title: true,
  description: true,
  severity: true,
  category: true,
  status: true,
  recommendedAction: true,
  relatedMetric: true,
  relatedEntity: true,
  sourceData: true,
  createdAt: true,
  ruleId: true,
} as const;

const SEVERITY_RANK: Record<InsightSeverity, number> = { INFO: 1, WARNING: 2, CRITICAL: 3 };
const STATUS_RANK: Record<InsightStatus, number> = {
  DISMISSED: 1,
  RESOLVED: 2,
  ACKNOWLEDGED: 3,
  NEW: 4,
};

/**
 * One grouped card returned by `getGroupedInsightsByBrand`.
 * Severity and status reflect the worst value across all entities in the group.
 * Category, title, recommendedAction, and relatedMetric come from the first
 * (most-recent) row in the group.
 */
export interface GroupedInsightListItem {
  /** ruleId when the group is rule-keyed; "ungrouped:<rowId>" for rule-less rows. */
  groupKey: string;
  ruleId: string | null;
  title: string;
  description: string;
  category: InsightCategory;
  /** Worst severity across all entities in the group. */
  severity: InsightSeverity;
  /** Most-open status across all entities in the group (NEW > ACKNOWLEDGED > RESOLVED > DISMISSED). */
  status: InsightStatus;
  recommendedAction: string;
  relatedMetric: string | null;
  /** Most-recent `createdAt` across all entities in the group. */
  createdAt: Date;
  entities: InsightEntityDetail[];
}

function extractSourceData(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  return raw as Record<string, unknown>;
}

/**
 * Lists `Insight` rows grouped by `ruleId` for the current user's active
 * brand, returning one `GroupedInsightListItem` per rule (or per ungrouped
 * row for insights without a linked rule), newest first.
 *
 * Note: `limit` applies to the row count before grouping (same semantics as
 * `getInsightsByBrand`). For MVP data volumes this is not a concern.
 */
export async function getGroupedInsightsByBrand(
  params: GetInsightsByBrandParams = {},
): Promise<GroupedInsightListItem[]> {
  const userId = await getCurrentUserId();
  const brandId = await getActiveBrandId(userId);

  const rows = await prisma.insight.findMany({
    where: {
      userId,
      brandId,
      ...(params.severity ? { severity: params.severity } : {}),
      ...(params.category ? { category: params.category } : {}),
      ...(params.status ? { status: params.status } : {}),
    },
    select: insightGroupedSelect,
    orderBy: { createdAt: "desc" },
    take: params.limit ?? DEFAULT_LIMIT,
  });

  // Group rows by ruleId; rows without a ruleId each form their own group.
  const groupMap = new Map<string, typeof rows>();
  for (const row of rows) {
    const key = row.ruleId ?? `ungrouped:${row.id}`;
    if (!groupMap.has(key)) groupMap.set(key, []);
    groupMap.get(key)!.push(row);
  }

  const groups: GroupedInsightListItem[] = [];
  for (const [key, groupRows] of groupMap) {
    const first = groupRows[0];

    const severity = groupRows.reduce(
      (worst, r) => (SEVERITY_RANK[r.severity] > SEVERITY_RANK[worst] ? r.severity : worst),
      first.severity,
    );
    const status = groupRows.reduce(
      (worst, r) => (STATUS_RANK[r.status] > STATUS_RANK[worst] ? r.status : worst),
      first.status,
    );
    const createdAt = groupRows.reduce(
      (newest, r) => (r.createdAt > newest ? r.createdAt : newest),
      first.createdAt,
    );

    const entities: InsightEntityDetail[] = groupRows.map((r) => {
      const sd = extractSourceData(r.sourceData);
      return {
        id: r.id,
        entityName: r.relatedEntity,
        metric: r.relatedMetric,
        actualValue: typeof sd?.actualValue === "number" ? sd.actualValue : null,
        thresholdValue: typeof sd?.thresholdValue === "number" ? sd.thresholdValue : null,
        comparisonOperator:
          typeof sd?.comparisonOperator === "string" ? sd.comparisonOperator : null,
        date: typeof sd?.date === "string" ? sd.date : null,
      };
    });

    groups.push({
      groupKey: key,
      ruleId: first.ruleId,
      title: first.title,
      description: first.description,
      category: first.category,
      severity,
      status,
      recommendedAction: first.recommendedAction,
      relatedMetric: first.relatedMetric,
      createdAt,
      entities,
    });
  }

  return groups;
}

// ---------------------------------------------------------------------------
// Status updates — bulk-update all raw Insight rows in a group.
// ---------------------------------------------------------------------------

/**
 * Updates the `status` field on every Insight row whose id is in `ids` and
 * whose `userId` matches the current user — enforcing ownership on every write.
 */
export async function updateInsightStatusBulk(
  ids: string[],
  status: InsightStatus,
): Promise<void> {
  if (ids.length === 0) return;
  const userId = await getCurrentUserId();
  await prisma.insight.updateMany({
    where: { id: { in: ids }, userId },
    data: { status },
  });
}

// ---------------------------------------------------------------------------
// Insight creation from triggered rule results (V3 rule engine)
// ---------------------------------------------------------------------------

const SEVERITY_TO_INSIGHT: Record<RuleSeverity, InsightSeverity> = {
  critical: "CRITICAL",
  high: "CRITICAL",
  medium: "WARNING",
  low: "INFO",
};

const CATEGORY_BY_SOURCE: Record<RuleSource, InsightCategory> = {
  SEARCH_CONSOLE: "SEO_OPPORTUNITY",
  GA4: "LANDING_PAGE_ISSUE",
  GOOGLE_ADS: "PAID_SEARCH_WASTE",
};

function categoryForSources(sources: RuleSource[]): InsightCategory {
  if (sources.includes("GOOGLE_ADS")) return CATEGORY_BY_SOURCE.GOOGLE_ADS;
  if (sources.includes("GA4")) return CATEGORY_BY_SOURCE.GA4;
  if (sources.includes("SEARCH_CONSOLE")) return CATEGORY_BY_SOURCE.SEARCH_CONSOLE;
  return "PERFORMANCE_WARNING";
}

export async function createInsightsFromTriggeredRulesAction(): Promise<CreateInsightsFromTriggeredRulesResult> {
  const userId = await getCurrentUserId();
  const brandId = await getActiveBrandId(userId);

  const allResults = await evaluateRulesPreviewAction();
  const triggeredResults = allResults.filter((r: RuleResult) => r.triggered);

  let createdCount = 0;
  let skippedCount = 0;

  for (const result of triggeredResults) {
    const primaryMetric = result.metricsUsed[0]?.metric ?? "unknown";
    const dedupeKey = `${result.ruleId}-${result.period}d`;

    const existing = await prisma.insight.findFirst({
      where: {
        userId,
        brandId,
        ruleId: result.ruleId,
        relatedMetric: primaryMetric,
        sourceData: { path: ["dedupeKey"], equals: dedupeKey },
      },
      select: { id: true },
    });

    if (existing) {
      skippedCount += 1;
      continue;
    }

    await prisma.insight.create({
      data: {
        userId,
        brandId,
        ruleId: result.ruleId,
        title: result.insightLabel || result.ruleName,
        description: result.explanation,
        severity: SEVERITY_TO_INSIGHT[result.severity],
        category: categoryForSources(result.sources),
        recommendedAction: result.recommendation,
        relatedMetric: primaryMetric,
        relatedEntity: null,
        sourceData: {
          dedupeKey,
          tier: result.tier,
          severity: result.severity,
          period: result.period,
          sources: result.sources,
          metricsUsed: result.metricsUsed.map((m) => ({
            metric: m.metric,
            currentValue: m.currentValue,
            previousValue: m.previousValue,
            percentChange: m.percentChange,
            threshold: m.threshold,
            operator: m.operator,
            passed: m.passed,
          })),
        } as unknown as Prisma.InputJsonValue,
        status: "NEW" satisfies InsightStatus,
      },
    });
    createdCount += 1;
  }

  return {
    createdCount,
    skippedCount,
    totalTriggered: triggeredResults.length,
  };
}
