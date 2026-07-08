import { prisma } from "@/lib/prisma";
import { getActiveBrandId } from "@/lib/brand";
import {
  isRuleConfigV3,
  AGGREGATION_METHOD,
  METRIC_TO_SNAPSHOT_COLUMN,
  SOURCE_ENTITY_TYPES,
  type MetricChangeDetail,
  type MetricType,
  type Rule,
  type RuleCondition,
  type RuleConfigV3,
  type RulePeriod,
  type RuleResult,
  type RuleSource,
} from "./types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function getCurrentUserId(): Promise<string> {
  const user = await prisma.user.findFirstOrThrow();
  return user.id;
}

function periodStart(days: number): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - days));
}

/**
 * Computes `(current - previous) / previous * 100`.
 * Returns `null` when `previous` is 0 (avoids division by zero).
 */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

// ---------------------------------------------------------------------------
// Metric aggregation
// ---------------------------------------------------------------------------

interface AggregatedMetrics {
  [metric: string]: number;
}

async function aggregateMetrics(
  brandId: string,
  sources: RuleSource[],
  from: Date,
  to: Date,
): Promise<AggregatedMetrics> {
  const entityTypes = sources.flatMap((s) => SOURCE_ENTITY_TYPES[s]);

  const snapshots = await prisma.metricSnapshot.findMany({
    where: {
      brandId,
      entityType: { in: entityTypes },
      date: { gte: from, lt: to },
    },
  });

  const sums: Record<string, number> = {};
  const counts: Record<string, number> = {};

  for (const snap of snapshots) {
    for (const [metricType, column] of Object.entries(METRIC_TO_SNAPSHOT_COLUMN)) {
      const raw = (snap as Record<string, unknown>)[column];
      if (typeof raw !== "number") continue;

      const method = AGGREGATION_METHOD[metricType] ?? "sum";

      if (method === "sum") {
        sums[metricType] = (sums[metricType] ?? 0) + raw;
        counts[metricType] = (counts[metricType] ?? 0) + 1;
      } else {
        sums[metricType] = (sums[metricType] ?? 0) + raw;
        counts[metricType] = (counts[metricType] ?? 0) + 1;
      }
    }
  }

  const result: AggregatedMetrics = {};
  for (const [metric, total] of Object.entries(sums)) {
    const method = AGGREGATION_METHOD[metric] ?? "sum";
    const count = counts[metric] ?? 1;
    result[metric] = method === "avg" ? total / count : total;
  }

  return result;
}

// ---------------------------------------------------------------------------
// Condition evaluation
// ---------------------------------------------------------------------------

function evaluateCondition(
  condition: RuleCondition,
  change: number,
): boolean {
  switch (condition.operator) {
    case ">":
      return change > condition.value;
    case "<":
      return change < -condition.value;
    case ">=":
      return change >= condition.value;
    case "<=":
      return change <= -condition.value;
    case "≈":
      return Math.abs(change) <= condition.value;
  }
}

function conditionSourceFor(metric: MetricType, sources: RuleSource[]): RuleSource {
  for (const source of sources) {
    const metrics = {
      GOOGLE_ADS: ["spend", "clicks", "impressions", "conversions", "cpa", "ctr", "cpc"],
      GA4: ["sessions", "users", "engagedSessions", "engagementRate", "keyEvents", "conversions", "landing_page_sessions"],
      SEARCH_CONSOLE: ["organic_clicks", "impressions", "ctr", "averagePosition"],
    } as Record<string, string[]>;
    if (metrics[source]?.includes(metric)) return source;
  }
  return sources[0];
}

// ---------------------------------------------------------------------------
// Explanation and recommendation generation
// ---------------------------------------------------------------------------

function generateExplanation(details: MetricChangeDetail[], period: RulePeriod): string {
  const parts = details
    .filter((d) => d.passed)
    .map((d) => {
      const dir = d.percentChange > 0 ? "increased" : d.percentChange < 0 ? "decreased" : "unchanged";
      return `${d.metric} ${dir} by ${Math.abs(d.percentChange).toFixed(1)}% over ${period}d`;
    });
  return parts.join("; ") + ".";
}

function generateRecommendation(details: MetricChangeDetail[]): string {
  const triggered = details.filter((d) => d.passed);
  if (triggered.length === 0) return "No action needed.";

  const metrics = triggered.map((d) => d.metric);

  if (metrics.includes("spend" as MetricType) && (metrics.includes("keyEvents" as MetricType) || metrics.includes("conversions" as MetricType))) {
    return "Review campaign efficiency — spend is rising without proportional conversion gains. Check targeting, bid strategy, and landing page relevance.";
  }
  if (metrics.includes("impressions" as MetricType) && metrics.includes("ctr" as MetricType)) {
    return "Visibility is growing but click-through is falling. Review ad copy, titles, and meta descriptions to improve relevance.";
  }
  if (metrics.includes("sessions" as MetricType) && metrics.includes("engagementRate" as MetricType)) {
    return "Traffic is up but engagement is dropping. Review landing page content, load times, and user intent alignment.";
  }
  if (metrics.includes("averagePosition" as MetricType) && metrics.includes("organic_clicks" as MetricType)) {
    return "Rankings improved but clicks haven't followed. Review title tags and meta descriptions to improve CTR from search results.";
  }
  if (metrics.includes("cpa" as MetricType)) {
    return "Cost per acquisition is rising. Review bid strategy, audience targeting, and conversion path friction.";
  }

  return `Review the following metrics that crossed thresholds: ${metrics.join(", ")}.`;
}

// ---------------------------------------------------------------------------
// Core evaluation
// ---------------------------------------------------------------------------

function evaluateRuleForPeriod(
  rule: Rule,
  config: RuleConfigV3,
  period: RulePeriod,
  currentMetrics: AggregatedMetrics,
  previousMetrics: AggregatedMetrics,
): RuleResult {
  const details: MetricChangeDetail[] = [];

  for (const condition of config.conditions) {
    const currentVal = currentMetrics[condition.metric] ?? 0;
    const previousVal = previousMetrics[condition.metric] ?? 0;
    const pctChange = percentChange(currentVal, previousVal);

    if (pctChange === null) {
      details.push({
        metric: condition.metric,
        source: conditionSourceFor(condition.metric, config.sources),
        currentValue: currentVal,
        previousValue: previousVal,
        percentChange: 0,
        threshold: condition.value,
        operator: condition.operator,
        baseline: condition.baseline,
        passed: false,
      });
      continue;
    }

    const passed = evaluateCondition(condition, pctChange);

    details.push({
      metric: condition.metric,
      source: conditionSourceFor(condition.metric, config.sources),
      currentValue: currentVal,
      previousValue: previousVal,
      percentChange: pctChange,
      threshold: condition.value,
      operator: condition.operator,
      baseline: condition.baseline,
      passed,
    });
  }

  const triggered = details.every((d) => d.passed) && details.length > 0;

  return {
    ruleId: rule.id,
    ruleName: rule.name,
    insightLabel: rule.insightLabel,
    triggered,
    tier: config.tier,
    severity: config.severity,
    period,
    sources: config.sources,
    explanation: triggered ? generateExplanation(details, period) : "No thresholds crossed.",
    recommendation: triggered ? generateRecommendation(details) : "No action needed.",
    metricsUsed: details,
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function evaluateRulesForBrand(): Promise<RuleResult[]> {
  const userId = await getCurrentUserId();
  const brandId = await getActiveBrandId(userId);

  const rules = await prisma.rule.findMany({
    where: { userId, brandId, isActive: true },
  });

  const v3Rules = rules.filter((r) => isRuleConfigV3(r.config));
  if (v3Rules.length === 0) return [];

  const allSources = new Set<RuleSource>();
  const allPeriods = new Set<RulePeriod>();

  for (const rule of v3Rules) {
    const cfg = rule.config as unknown as RuleConfigV3;
    for (const s of cfg.sources) allSources.add(s);
    for (const p of cfg.periods) allPeriods.add(p);
  }

  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  const periodData = new Map<RulePeriod, { current: AggregatedMetrics; previous: AggregatedMetrics }>();
  const sourcesArr = Array.from(allSources);

  await Promise.all(
    Array.from(allPeriods).map(async (period) => {
      const currentStart = periodStart(period);
      const previousStart = periodStart(period * 2);
      const previousEnd = currentStart;

      const [current, previous] = await Promise.all([
        aggregateMetrics(brandId, sourcesArr, currentStart, today),
        aggregateMetrics(brandId, sourcesArr, previousStart, previousEnd),
      ]);

      periodData.set(period, { current, previous });
    }),
  );

  const results: RuleResult[] = [];

  for (const rule of v3Rules) {
    const cfg = rule.config as unknown as RuleConfigV3;

    for (const period of cfg.periods) {
      const data = periodData.get(period);
      if (!data) continue;

      results.push(evaluateRuleForPeriod(rule, cfg, period, data.current, data.previous));
    }
  }

  return results;
}

export async function evaluateRulesPreviewAction(): Promise<RuleResult[]> {
  return evaluateRulesForBrand();
}
