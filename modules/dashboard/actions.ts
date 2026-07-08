import { prisma } from "@/lib/prisma";
import type { DataTableData, MetricCardData, QueryComparisonRow, TrendState } from "./mock-data";
import type { DateRangeOption } from "./types";
import { GA4_METRICS, SEARCH_CONSOLE_METRICS, GOOGLE_ADS_METRICS, type MetricDefinition } from "./metrics/definitions";
import { isGoogleAdsTotalRowName } from "@/modules/integrations/google-ads/csv-import";
import { getComparisonDateRanges, pctChange, formatChange, computeTrend } from "./utils/date-ranges";

const GOOGLE_ADS_ENTITY_TYPE = "google_ads_campaign";
const SEARCH_CONSOLE_PROPERTY_DAY_ENTITY_TYPE = "search_console_property_day";
const GA4_PROPERTY_DAY_ENTITY_TYPE = "ga4_property_day";
const GA4_PROPERTY_TOTAL_ENTITY_TYPE = "ga4_property_total";
const GA4_SOURCE_MEDIUM_ENTITY_TYPE = "ga4_source_medium";

/** Preset ranges that map to server-side date filtering. */
export type DashboardPresetRange = Exclude<DateRangeOption, "custom">;

const RANGE_DAYS: Record<DashboardPresetRange, number> = {
  yesterday: 1,
  last_7_days: 7,
  last_30_days: 30,
  last_90_days: 90,
};

const RANGE_LABELS: Record<DashboardPresetRange, string> = {
  yesterday: "Yesterday",
  last_7_days: "Last 7 complete days",
  last_30_days: "Last 30 complete days",
  last_90_days: "Last 90 complete days",
};

function getDashboardDateRange(range: DashboardPresetRange): { gte: Date; lte: Date } {
  const now = new Date();
  const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  const start = new Date(Date.UTC(yesterday.getUTCFullYear(), yesterday.getUTCMonth(), yesterday.getUTCDate() - (RANGE_DAYS[range] - 1)));
  return { gte: start, lte: yesterday };
}

function fmtCurrency(value: number): string {
  return `$${Math.round(value).toLocaleString("en-US")}`;
}

function fmtNumber(value: number): string {
  return value.toLocaleString("en-US");
}

function fmtPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function rawMetricValue(
  def: MetricDefinition,
  totals: Record<string, number>,
  rowCount?: number,
): number {
  if (def.aggregation === "derived" && def.derivedFrom) {
    const num = totals[def.derivedFrom.numerator] ?? 0;
    const den = totals[def.derivedFrom.denominator] ?? 0;
    return den === 0 ? 0 : num / den;
  }
  if (def.aggregation === "avg_daily") {
    const sum = totals[def.field] ?? 0;
    const count = rowCount ?? 1;
    return count > 0 ? sum / count : 0;
  }
  return totals[def.field] ?? 0;
}

function buildCard(
  id: string,
  title: string,
  value: string,
  source: MetricCardData["source"],
  range: DashboardPresetRange,
  currentRaw: number,
  previousRaw: number,
): MetricCardData {
  const pct = pctChange(currentRaw, previousRaw);
  return {
    id,
    title,
    value,
    change: formatChange(pct),
    trend: computeTrend(id, pct),
    helperLabel: RANGE_LABELS[range],
    source,
  };
}

function sumRows<T extends Record<string, number | null>>(
  rows: T[],
  fields: (keyof T)[],
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const f of fields) totals[f as string] = 0;
  for (const row of rows) {
    for (const f of fields) {
      totals[f as string] += (row[f] as number | null) ?? 0;
    }
  }
  return totals;
}

/**
 * Aggregates MetricSnapshot rows for the given brand over the requested date
 * range and its previous-period equivalent, returning a map of
 * mockDataKey → MetricCardData with current value AND comparison change.
 */
export async function getDashboardMetrics(
  brandId: string,
  range: DashboardPresetRange = "last_7_days",
): Promise<Record<string, MetricCardData>> {
  const rangeDays = RANGE_DAYS[range];
  const { current: currentRange, previous: prevRange } = getComparisonDateRanges(rangeDays);

  const activeDataSourceIds = await prisma.dataSource.findMany({
    where: { brandId, isActive: true },
    select: { id: true },
  }).then((rows) => rows.map((r) => r.id));

  const activeFilter = { dataSourceId: { in: activeDataSourceIds } };
  const adsFields = { clicks: true, impressions: true, cost: true, conversions: true } as const;
  const scFields = { clicks: true, impressions: true } as const;
  const ga4Fields = { users: true, sessions: true, engagedSessions: true, conversions: true } as const;

  const rangeTotalSelect = { users: true, sessions: true, engagedSessions: true, conversions: true, metadata: true } as const;

  const [
    adsRowsCur, adsRowsPrev,
    scRowsCur, scRowsPrev,
    ga4RowsCur, ga4RowsPrev,
    rangeTotalCur, rangeTotalPrev,
  ] = await Promise.all([
    prisma.metricSnapshot.findMany({ where: { brandId, entityType: GOOGLE_ADS_ENTITY_TYPE, date: currentRange, ...activeFilter }, select: adsFields }),
    prisma.metricSnapshot.findMany({ where: { brandId, entityType: GOOGLE_ADS_ENTITY_TYPE, date: prevRange, ...activeFilter }, select: adsFields }),
    prisma.metricSnapshot.findMany({ where: { brandId, entityType: SEARCH_CONSOLE_PROPERTY_DAY_ENTITY_TYPE, date: currentRange, ...activeFilter }, select: scFields }),
    prisma.metricSnapshot.findMany({ where: { brandId, entityType: SEARCH_CONSOLE_PROPERTY_DAY_ENTITY_TYPE, date: prevRange, ...activeFilter }, select: scFields }),
    prisma.metricSnapshot.findMany({ where: { brandId, entityType: GA4_PROPERTY_DAY_ENTITY_TYPE, date: currentRange, ...activeFilter }, select: ga4Fields }),
    prisma.metricSnapshot.findMany({ where: { brandId, entityType: GA4_PROPERTY_DAY_ENTITY_TYPE, date: prevRange, ...activeFilter }, select: ga4Fields }),
    prisma.metricSnapshot.findFirst({
      where: { brandId, entityType: GA4_PROPERTY_TOTAL_ENTITY_TYPE, entityId: `range_total_${rangeDays}`, date: currentRange.lte, ...activeFilter },
      select: rangeTotalSelect,
    }),
    prisma.metricSnapshot.findFirst({
      where: { brandId, entityType: GA4_PROPERTY_TOTAL_ENTITY_TYPE, entityId: `range_total_${rangeDays}`, date: prevRange.lte, ...activeFilter },
      select: rangeTotalSelect,
    }),
  ]);

  const result: Record<string, MetricCardData> = {};

  // --- Google Ads ---
  if (adsRowsCur.length > 0 || adsRowsPrev.length > 0) {
    const curTotals = sumRows(adsRowsCur, ["clicks", "impressions", "cost", "conversions"]);
    const prevTotals = sumRows(adsRowsPrev, ["clicks", "impressions", "cost", "conversions"]);
    for (const def of GOOGLE_ADS_METRICS) {
      const cur = rawMetricValue(def, curTotals);
      const prev = rawMetricValue(def, prevTotals);
      result[def.id] = buildCard(def.id, def.label, formatMetricValue(def, curTotals), "Google Ads", range, cur, prev);
    }
  }

  // --- Search Console ---
  if (scRowsCur.length > 0 || scRowsPrev.length > 0) {
    const curTotals = sumRows(scRowsCur, ["clicks", "impressions"]);
    const prevTotals = sumRows(scRowsPrev, ["clicks", "impressions"]);
    for (const def of SEARCH_CONSOLE_METRICS) {
      const cur = rawMetricValue(def, curTotals);
      const prev = rawMetricValue(def, prevTotals);
      result[def.id] = buildCard(def.id, def.label, formatMetricValue(def, curTotals), "Search Console", range, cur, prev);
    }
  }

  // --- GA4 daily metrics ---
  if (ga4RowsCur.length > 0 || ga4RowsPrev.length > 0) {
    const curTotals = sumRows(ga4RowsCur, ["users", "sessions", "engagedSessions", "conversions"]);
    const prevTotals = sumRows(ga4RowsPrev, ["users", "sessions", "engagedSessions", "conversions"]);
    for (const def of GA4_METRICS) {
      const cur = rawMetricValue(def, curTotals, ga4RowsCur.length);
      const prev = rawMetricValue(def, prevTotals, ga4RowsPrev.length);
      result[def.id] = buildCard(def.id, def.label, formatMetricValue(def, curTotals, ga4RowsCur.length), "GA4", range, cur, prev);
    }
  }

  // --- GA4 range-total metrics (activeUsers, newUsers, engagementRate, keyEvents) ---
  // Both current and previous values come from ga4_property_total rows synced
  // by the GA4 sync for each range period AND its previous comparison window.
  // Active users and new users are GA4-deduplicated and must never be summed
  // from daily rows.
  if (rangeTotalCur || rangeTotalPrev) {
    const curMeta = (rangeTotalCur?.metadata ?? {}) as Record<string, unknown>;
    const prevMeta = (rangeTotalPrev?.metadata ?? {}) as Record<string, unknown>;

    const curActive = rangeTotalCur?.users ?? 0;
    const prevActive = rangeTotalPrev?.users ?? 0;
    result["activeUsers"] = buildCard("activeUsers", "Active users", fmtNumber(curActive), "GA4", range, curActive, prevActive);

    const curNew = typeof curMeta.newUsers === "number" ? Math.round(curMeta.newUsers) : 0;
    const prevNew = typeof prevMeta.newUsers === "number" ? Math.round(prevMeta.newUsers) : 0;
    result["newUsers"] = buildCard("newUsers", "New users", fmtNumber(curNew), "GA4", range, curNew, prevNew);

    const curEng = typeof curMeta.engagementRate === "number" ? curMeta.engagementRate : 0;
    const prevEng = typeof prevMeta.engagementRate === "number" ? prevMeta.engagementRate : 0;
    result["engagementRate"] = buildCard("engagementRate", "Engagement rate", `${(curEng * 100).toFixed(2)}%`, "GA4", range, curEng, prevEng);
  }

  return result;
}

/**
 * Formats a metric value according to its definition, using the pre-aggregated
 * totals map. Handles sum, avg_daily, and derived aggregation methods.
 */
function formatMetricValue(
  def: MetricDefinition,
  totals: Record<string, number>,
  rowCount?: number,
): string {
  if (def.aggregation === "derived" && def.derivedFrom) {
    const num = totals[def.derivedFrom.numerator] ?? 0;
    const den = totals[def.derivedFrom.denominator] ?? 0;
    if (den === 0) return "—";
    const value = num / den;
    if (def.format === "percent") return fmtPercent(value);
    if (def.format === "currency") return fmtCurrency(value);
    return fmtNumber(Math.round(value));
  }

  if (def.aggregation === "avg_daily") {
    const sum = totals[def.field] ?? 0;
    const count = rowCount ?? 1;
    const avg = count > 0 ? sum / count : 0;
    return fmtNumber(Math.round(avg));
  }

  const value = totals[def.field] ?? 0;
  if (def.format === "currency") return fmtCurrency(value);
  if (def.format === "percent") return fmtPercent(value);
  return fmtNumber(Math.round(value));
}

// ---------------------------------------------------------------------------
// Google Ads campaign table — "Top campaigns" widget
// ---------------------------------------------------------------------------

const TOP_CAMPAIGNS_COLUMNS: DataTableData["columns"] = [
  { key: "campaign", label: "Campaign" },
  { key: "spend", label: "Spend", align: "right" },
  { key: "clicks", label: "Clicks", align: "right" },
  { key: "impressions", label: "Impressions", align: "right" },
  { key: "ctr", label: "CTR", align: "right" },
  { key: "conversions", label: "Conversions", align: "right" },
  { key: "costPerConversion", label: "Cost / conversion", align: "right" },
];

const TOP_CAMPAIGNS_EMPTY_MESSAGE = "No synced campaign data for this project.";
const TOP_CAMPAIGNS_LIMIT = 10;

/**
 * Aggregates google_ads_campaign MetricSnapshot rows for the given brand over
 * the requested date range, groups by entityId (campaign ID), and returns a
 * `DataTableData` keyed as "topCampaigns" — the same mockDataKey used by the
 * ads-top-campaigns widget config. Returning the key even when rows is empty
 * prevents the widget from falling back to mock data.
 *
 * Aggregation: SUM cost, clicks, impressions, conversions per campaign.
 * Derived: CTR = SUM(clicks) / SUM(impressions); CPA = SUM(cost) / SUM(conversions).
 * Sort: totalCost DESC, top 10 only.
 */
export async function getGoogleAdsCampaignTableData(
  brandId: string,
  range: DashboardPresetRange = "last_7_days",
): Promise<Record<string, DataTableData>> {
  const dateRange = getDashboardDateRange(range);

  const activeDataSourceIds = await prisma.dataSource.findMany({
    where: { brandId, isActive: true },
    select: { id: true },
  }).then((rows) => rows.map((r) => r.id));

  const snapshots = await prisma.metricSnapshot.findMany({
    where: { brandId, entityType: GOOGLE_ADS_ENTITY_TYPE, date: dateRange, dataSourceId: { in: activeDataSourceIds } },
    select: { entityId: true, entityName: true, cost: true, clicks: true, impressions: true, conversions: true },
  });

  if (snapshots.length === 0) {
    return { topCampaigns: { columns: TOP_CAMPAIGNS_COLUMNS, rows: [], emptyMessage: TOP_CAMPAIGNS_EMPTY_MESSAGE } };
  }

  const byKey = new Map<string, { name: string; cost: number; clicks: number; impressions: number; conversions: number }>();
  for (const row of snapshots) {
    const key = row.entityId ?? row.entityName ?? "(unknown)";
    const name = row.entityName ?? row.entityId ?? "(unknown)";
    if (isGoogleAdsTotalRowName(name)) continue;
    const existing = byKey.get(key);
    if (existing) {
      existing.cost += row.cost ?? 0;
      existing.clicks += row.clicks ?? 0;
      existing.impressions += row.impressions ?? 0;
      existing.conversions += row.conversions ?? 0;
    } else {
      byKey.set(key, {
        name,
        cost: row.cost ?? 0,
        clicks: row.clicks ?? 0,
        impressions: row.impressions ?? 0,
        conversions: row.conversions ?? 0,
      });
    }
  }

  const tableRows = Array.from(byKey.values())
    .sort((a, b) => b.cost - a.cost)
    .slice(0, TOP_CAMPAIGNS_LIMIT)
    .map((c) => ({
      campaign: c.name,
      spend: fmtCurrency(c.cost),
      clicks: fmtNumber(c.clicks),
      impressions: fmtNumber(c.impressions),
      ctr: c.impressions > 0 ? fmtPercent(c.clicks / c.impressions) : "—",
      conversions: fmtNumber(Math.round(c.conversions)),
      costPerConversion: c.conversions > 0 ? fmtCurrency(c.cost / c.conversions) : "—",
    }));

  return { topCampaigns: { columns: TOP_CAMPAIGNS_COLUMNS, rows: tableRows, emptyMessage: TOP_CAMPAIGNS_EMPTY_MESSAGE } };
}

// ---------------------------------------------------------------------------
// Paid vs Organic query comparison — merges SC queries + Ads search terms
// ---------------------------------------------------------------------------

const SEARCH_CONSOLE_QUERY_DAY_ENTITY_TYPE = "search_console_query_day";
const GOOGLE_ADS_SEARCH_TERM_ENTITY_TYPE = "google_ads_search_term";
const COMPARISON_ROW_LIMIT = 50;

interface ScAgg { clicks: number; impressions: number; positionSum: number; positionCount: number }
interface AdsAgg { clicks: number; impressions: number; cost: number; conversions: number; matchType: string }

export async function getQueryComparisonData(
  brandId: string,
  range: DashboardPresetRange = "last_7_days",
): Promise<QueryComparisonRow[]> {
  const dateRange = getDashboardDateRange(range);

  const activeDataSourceIds = await prisma.dataSource.findMany({
    where: { brandId, isActive: true },
    select: { id: true },
  }).then((rows) => rows.map((r) => r.id));

  const [scRows, adsRows] = await Promise.all([
    prisma.metricSnapshot.findMany({
      where: { brandId, entityType: SEARCH_CONSOLE_QUERY_DAY_ENTITY_TYPE, date: dateRange, dataSourceId: { in: activeDataSourceIds } },
      select: { entityName: true, clicks: true, impressions: true, averagePosition: true },
    }),
    prisma.metricSnapshot.findMany({
      where: { brandId, entityType: GOOGLE_ADS_SEARCH_TERM_ENTITY_TYPE, date: dateRange, dataSourceId: { in: activeDataSourceIds } },
      select: { entityName: true, clicks: true, impressions: true, cost: true, conversions: true, metadata: true },
    }),
  ]);

  if (scRows.length === 0 && adsRows.length === 0) return [];

  const scByQuery = new Map<string, ScAgg>();
  for (const row of scRows) {
    const query = (row.entityName ?? "").toLowerCase();
    if (!query) continue;
    if (isGoogleAdsTotalRowName(query)) continue;
    const existing = scByQuery.get(query);
    if (existing) {
      existing.clicks += row.clicks ?? 0;
      existing.impressions += row.impressions ?? 0;
      if (row.averagePosition != null) { existing.positionSum += row.averagePosition; existing.positionCount++; }
    } else {
      scByQuery.set(query, {
        clicks: row.clicks ?? 0,
        impressions: row.impressions ?? 0,
        positionSum: row.averagePosition ?? 0,
        positionCount: row.averagePosition != null ? 1 : 0,
      });
    }
  }

  const adsByTerm = new Map<string, AdsAgg>();
  for (const row of adsRows) {
    const term = (row.entityName ?? "").toLowerCase();
    if (!term) continue;
    if (isGoogleAdsTotalRowName(term)) continue;
    const meta = row.metadata as Record<string, unknown> | null;
    const matchType = typeof meta?.matchType === "string" ? meta.matchType : "—";
    const existing = adsByTerm.get(term);
    if (existing) {
      existing.clicks += row.clicks ?? 0;
      existing.impressions += row.impressions ?? 0;
      existing.cost += row.cost ?? 0;
      existing.conversions += row.conversions ?? 0;
      if (matchType !== "—") existing.matchType = matchType;
    } else {
      adsByTerm.set(term, {
        clicks: row.clicks ?? 0,
        impressions: row.impressions ?? 0,
        cost: row.cost ?? 0,
        conversions: row.conversions ?? 0,
        matchType,
      });
    }
  }

  const allKeywords = new Set([...scByQuery.keys(), ...adsByTerm.keys()]);

  const merged: { keyword: string; sc: ScAgg | undefined; ads: AdsAgg | undefined; totalClicks: number }[] = [];
  for (const kw of allKeywords) {
    const sc = scByQuery.get(kw);
    const ads = adsByTerm.get(kw);
    const totalClicks = (sc?.clicks ?? 0) + (ads?.clicks ?? 0);
    merged.push({ keyword: kw, sc, ads, totalClicks });
  }

  merged.sort((a, b) => b.totalClicks - a.totalClicks);
  const top = merged.slice(0, COMPARISON_ROW_LIMIT);

  return top.map((entry, i) => {
    const hasSc = !!entry.sc;
    const hasAds = !!entry.ads;

    let source: string;
    let opportunityType: string;
    let priority: "Low" | "Medium" | "High";
    let recommendedAction: string;

    if (hasSc && hasAds) {
      source = "Both";
      opportunityType = "Both paid and organic";
      priority = "Medium";
      recommendedAction = "Keyword appears in both paid and organic — compare performance and check for cannibalization.";
    } else if (hasAds) {
      source = "Google Ads";
      opportunityType = "Paid only";
      priority = "Low";
      recommendedAction = "Paid keyword with no organic presence — consider creating content to rank organically.";
    } else {
      source = "Search Console";
      opportunityType = "Organic only";
      priority = "Low";
      recommendedAction = hasAds ? "" : (adsRows.length > 0
        ? "Organic keyword with no paid coverage."
        : "Organic keyword — Google Ads data not imported yet.");
    }

    return {
      id: `cmp-${i}`,
      searchTerm: hasAds ? entry.keyword : "—",
      organicQuery: hasSc ? entry.keyword : "—",
      matchType: entry.ads?.matchType ?? "—",
      cost: hasAds ? fmtCurrency(entry.ads!.cost) : "—",
      conversions: hasAds ? fmtNumber(Math.round(entry.ads!.conversions)) : "—",
      adsClicks: hasAds ? fmtNumber(entry.ads!.clicks) : "—",
      organicClicks: hasSc ? fmtNumber(entry.sc!.clicks) : "—",
      organicImpressions: hasSc ? fmtNumber(entry.sc!.impressions) : "—",
      organicCtr: hasSc && entry.sc!.impressions > 0 ? fmtPercent(entry.sc!.clicks / entry.sc!.impressions) : "—",
      averagePosition: hasSc && entry.sc!.positionCount > 0 ? (entry.sc!.positionSum / entry.sc!.positionCount).toFixed(1) : "—",
      opportunityType,
      priority,
      recommendedAction,
    };
  });
}

// ---------------------------------------------------------------------------
// Source / Medium data for the dashboard traffic acquisition section
// ---------------------------------------------------------------------------

export interface SourceMediumTableRow {
  sourceMedium: string;
  activeUsers: number;
  sessions: number;
  averageSessionDuration: number;
  keyEvents: number;
  activeUsersChange: string;
  sessionsChange: string;
  keyEventsChange: string;
  activeUsersTrend: TrendState;
  sessionsTrend: TrendState;
  keyEventsTrend: TrendState;
}

export interface SourceMediumChartPoint {
  date: string;
  sourceMedium: string;
  activeUsers: number;
}

export interface SourceMediumData {
  tableRows: SourceMediumTableRow[];
  chartPoints: SourceMediumChartPoint[];
  sourceMediumOptions: string[];
}

interface SmAccum {
  activeUsers: number;
  sessions: number;
  durationSum: number;
  durationCount: number;
  keyEvents: number;
}

function accumulateSourceMediumRows(
  rows: { entityName: string | null; users: number | null; sessions: number | null; keyEvents: number | null; metadata: unknown; date: Date }[],
  tableAccum: Map<string, SmAccum>,
  chartAccum?: Map<string, number>,
) {
  for (const row of rows) {
    const sourceMedium = row.entityName ?? "(unknown)";
    const activeUsers = row.users ?? 0;
    const sessions = row.sessions ?? 0;
    const keyEvents = row.keyEvents ?? 0;

    let avgDuration = 0;
    if (typeof row.metadata === "object" && row.metadata !== null && !Array.isArray(row.metadata)) {
      const d = (row.metadata as Record<string, unknown>).averageSessionDuration;
      if (typeof d === "number" && !isNaN(d)) avgDuration = d;
    }

    const existing = tableAccum.get(sourceMedium);
    if (existing) {
      existing.activeUsers += activeUsers;
      existing.sessions += sessions;
      existing.keyEvents += keyEvents;
      if (avgDuration > 0) {
        existing.durationSum += avgDuration * sessions;
        existing.durationCount += sessions;
      }
    } else {
      tableAccum.set(sourceMedium, {
        activeUsers,
        sessions,
        keyEvents,
        durationSum: avgDuration * sessions,
        durationCount: sessions,
      });
    }

    if (chartAccum) {
      const dateKey = row.date.toISOString().slice(0, 10);
      const chartKey = `${dateKey}|${sourceMedium}`;
      chartAccum.set(chartKey, (chartAccum.get(chartKey) ?? 0) + activeUsers);
    }
  }
}

export async function getSourceMediumData(
  brandId: string,
  range: DashboardPresetRange = "last_7_days",
): Promise<SourceMediumData> {
  const rangeDays = RANGE_DAYS[range];
  const { current: currentRange, previous: prevRange } = getComparisonDateRanges(rangeDays);

  const smSelect = { date: true, entityName: true, users: true, sessions: true, keyEvents: true, metadata: true } as const;

  const [curRows, prevRows] = await Promise.all([
    prisma.metricSnapshot.findMany({ where: { brandId, entityType: GA4_SOURCE_MEDIUM_ENTITY_TYPE, date: currentRange }, select: smSelect }),
    prisma.metricSnapshot.findMany({ where: { brandId, entityType: GA4_SOURCE_MEDIUM_ENTITY_TYPE, date: prevRange }, select: smSelect }),
  ]);

  const curAccum = new Map<string, SmAccum>();
  const prevAccum = new Map<string, SmAccum>();
  const chartAccum = new Map<string, number>();

  accumulateSourceMediumRows(curRows, curAccum, chartAccum);
  accumulateSourceMediumRows(prevRows, prevAccum);

  const tableRows: SourceMediumTableRow[] = [];
  for (const [sourceMedium, cur] of curAccum) {
    const prev = prevAccum.get(sourceMedium);
    const prevUsers = prev?.activeUsers ?? 0;
    const prevSessions = prev?.sessions ?? 0;
    const prevKeyEvents = prev?.keyEvents ?? 0;

    const usersPct = pctChange(cur.activeUsers, prevUsers);
    const sessionsPct = pctChange(cur.sessions, prevSessions);
    const keyEventsPct = pctChange(cur.keyEvents, prevKeyEvents);

    tableRows.push({
      sourceMedium,
      activeUsers: cur.activeUsers,
      sessions: cur.sessions,
      averageSessionDuration: cur.durationCount > 0 ? cur.durationSum / cur.durationCount : 0,
      keyEvents: cur.keyEvents,
      activeUsersChange: formatChange(usersPct),
      sessionsChange: formatChange(sessionsPct),
      keyEventsChange: formatChange(keyEventsPct),
      activeUsersTrend: computeTrend("activeUsers", usersPct),
      sessionsTrend: computeTrend("sessions", sessionsPct),
      keyEventsTrend: computeTrend("keyEvents", keyEventsPct),
    });
  }
  tableRows.sort((a, b) => b.activeUsers - a.activeUsers);

  const top10 = tableRows.slice(0, 10);
  const sourceMediumOptions = top10.map((r) => r.sourceMedium);

  const chartPoints: SourceMediumChartPoint[] = [];
  for (const [key, activeUsers] of chartAccum) {
    const [date, sourceMedium] = key.split("|");
    if (sourceMediumOptions.includes(sourceMedium)) {
      chartPoints.push({ date, sourceMedium, activeUsers });
    }
  }
  chartPoints.sort((a, b) => a.date.localeCompare(b.date));

  return { tableRows: top10, chartPoints, sourceMediumOptions };
}
