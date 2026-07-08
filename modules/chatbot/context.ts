/**
 * Brand analytics context builder for the chatbot.
 *
 * Builds a compact, token-safe summary of the active brand's imported data
 * from GA4, Search Console, and Google Ads. Designed to be injected into the
 * chatbot's system prompt so the LLM can answer questions grounded in real data.
 *
 * No OpenAI calls — this is pure data retrieval and formatting.
 */
import { prisma } from "@/lib/prisma";
import type {
  BrandAnalyticsContext,
  BuildBrandAnalyticsContextInput,
  InsightSummary,
  OverlapRow,
  PlatformSummary,
  RuleSummary,
  SummaryRow,
  WeeklyTrend,
} from "./types";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const TOP_QUERIES = 20;
const TOP_PAGES = 20;
const TOP_CAMPAIGNS = 20;
const TOP_SEARCH_TERMS = 20;
const TOP_OVERLAPS = 10;
const TOP_INSIGHTS = 10;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function dateRange(rangeDays: number): { gte: Date; lte: Date; startStr: string; endStr: string } {
  const now = new Date();
  const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  const start = new Date(Date.UTC(yesterday.getUTCFullYear(), yesterday.getUTCMonth(), yesterday.getUTCDate() - (rangeDays - 1)));
  return {
    gte: start,
    lte: yesterday,
    startStr: start.toISOString().slice(0, 10),
    endStr: yesterday.toISOString().slice(0, 10),
  };
}

function weeklyBuckets(rows: { date: Date; value: number }[]): WeeklyTrend[] {
  const buckets = new Map<string, number>();
  for (const row of rows) {
    const d = new Date(row.date);
    const dayOfWeek = d.getUTCDay();
    const monday = new Date(d.getTime() - ((dayOfWeek === 0 ? 6 : dayOfWeek - 1) * 86_400_000));
    const key = monday.toISOString().slice(0, 10);
    buckets.set(key, (buckets.get(key) ?? 0) + row.value);
  }
  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekStart, value]) => ({ weekStart, value }));
}

function fmtNum(n: number): string {
  return n.toLocaleString("en-US");
}

function fmtCurrency(n: number): string {
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtPct(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

// ---------------------------------------------------------------------------
// Context builder
// ---------------------------------------------------------------------------

export async function buildBrandAnalyticsContext(
  input: BuildBrandAnalyticsContextInput,
): Promise<BrandAnalyticsContext> {
  const rangeDays = parseInt(input.range, 10);
  const { gte, lte, startStr, endStr } = dateRange(rangeDays);
  const dateFilter = { gte, lte };

  const user = await prisma.user.findFirstOrThrow({ select: { id: true } });

  let brandId = input.brandId;
  let brandName = "";
  if (brandId) {
    const brand = await prisma.brand.findFirstOrThrow({ where: { id: brandId }, select: { name: true } });
    brandName = brand.name;
  } else {
    const brand = await prisma.brand.findFirst({
      where: { userId: user.id, status: "ACTIVE" },
      select: { id: true, name: true },
      orderBy: { createdAt: "asc" },
    });
    if (!brand) throw new Error("No active brand found");
    brandId = brand.id;
    brandName = brand.name;
  }

  const activeDs = await prisma.dataSource.findMany({
    where: { brandId, isActive: true },
    select: { id: true, integrationId: true },
  });
  const activeDataSourceIds = activeDs.map((d) => d.id);

  const integrations = await prisma.integration.findMany({
    where: { brandId, status: "CONNECTED" },
    select: { platform: true },
  });
  const connectedPlatforms = new Set(integrations.map((i) => i.platform));

  const connectedSources: string[] = [];
  const missingSources: string[] = [];
  for (const [platform, label] of [["GOOGLE_ANALYTICS_4", "GA4"], ["GOOGLE_SEARCH_CONSOLE", "Search Console"], ["GOOGLE_ADS", "Google Ads"]] as const) {
    if (connectedPlatforms.has(platform)) connectedSources.push(label);
    else missingSources.push(label);
  }

  const dsFilter = { dataSourceId: { in: activeDataSourceIds } };

  // --- GA4 ---
  const ga4PropertyDayRows = await prisma.metricSnapshot.findMany({
    where: { brandId, entityType: "ga4_property_day", date: dateFilter, ...dsFilter },
    select: { date: true, sessions: true, users: true, engagedSessions: true, conversions: true },
  });

  const ga4: PlatformSummary = { available: ga4PropertyDayRows.length > 0 };
  if (ga4.available) {
    let sessions = 0, users = 0, engaged = 0, keyEvents = 0;
    for (const r of ga4PropertyDayRows) {
      sessions += r.sessions ?? 0;
      users += r.users ?? 0;
      engaged += r.engagedSessions ?? 0;
      keyEvents += r.conversions ?? 0;
    }
    ga4.totalSessions = sessions;
    ga4.totalUsers = users;
    ga4.totalEngagedSessions = engaged;
    ga4.totalKeyEvents = Math.round(keyEvents);
    ga4.weeklyTrend = weeklyBuckets(ga4PropertyDayRows.map((r) => ({ date: r.date, value: r.sessions ?? 0 })));
  }

  const ga4LandingPageRows = ga4.available ? await prisma.metricSnapshot.findMany({
    where: { brandId, entityType: "ga4_landing_page_channel", date: dateFilter, ...dsFilter },
    select: { entityName: true, sessions: true },
  }) : [];

  const lpMap = new Map<string, number>();
  for (const r of ga4LandingPageRows) {
    const name = r.entityName ?? "(unknown)";
    lpMap.set(name, (lpMap.get(name) ?? 0) + (r.sessions ?? 0));
  }
  const ga4LandingPages: SummaryRow[] = Array.from(lpMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP_PAGES)
    .map(([name, sessions]) => ({ name, sessions }));

  // --- Search Console ---
  const scPropertyDayRows = await prisma.metricSnapshot.findMany({
    where: { brandId, entityType: "search_console_property_day", date: dateFilter, ...dsFilter },
    select: { date: true, clicks: true, impressions: true },
  });

  const searchConsole: PlatformSummary = { available: scPropertyDayRows.length > 0 };
  if (searchConsole.available) {
    let clicks = 0, impressions = 0;
    for (const r of scPropertyDayRows) {
      clicks += r.clicks ?? 0;
      impressions += r.impressions ?? 0;
    }
    searchConsole.totalClicks = clicks;
    searchConsole.totalImpressions = impressions;
    searchConsole.ctr = impressions > 0 ? fmtPct(clicks / impressions) : "0%";
    searchConsole.weeklyTrend = weeklyBuckets(scPropertyDayRows.map((r) => ({ date: r.date, value: r.clicks ?? 0 })));
  }

  const scQueryRows = searchConsole.available ? await prisma.metricSnapshot.findMany({
    where: { brandId, entityType: "search_console_query_day", date: dateFilter, ...dsFilter },
    select: { entityName: true, clicks: true, impressions: true },
  }) : [];

  const qMap = new Map<string, { clicks: number; impressions: number }>();
  for (const r of scQueryRows) {
    const name = r.entityName ?? "(unknown)";
    const ex = qMap.get(name);
    if (ex) { ex.clicks += r.clicks ?? 0; ex.impressions += r.impressions ?? 0; }
    else qMap.set(name, { clicks: r.clicks ?? 0, impressions: r.impressions ?? 0 });
  }
  const scTopQueries: SummaryRow[] = Array.from(qMap.entries())
    .sort((a, b) => b[1].clicks - a[1].clicks)
    .slice(0, TOP_QUERIES)
    .map(([name, d]) => ({ name, clicks: d.clicks, impressions: d.impressions }));
  searchConsole.topItems = scTopQueries;

  // --- Google Ads ---
  const adsCampaignRows = await prisma.metricSnapshot.findMany({
    where: { brandId, entityType: "google_ads_campaign", date: dateFilter, ...dsFilter },
    select: { entityName: true, clicks: true, impressions: true, cost: true, conversions: true },
  });

  const googleAds: PlatformSummary = { available: adsCampaignRows.length > 0 };
  if (googleAds.available) {
    let clicks = 0, impressions = 0, cost = 0, conversions = 0;
    for (const r of adsCampaignRows) {
      clicks += r.clicks ?? 0;
      impressions += r.impressions ?? 0;
      cost += r.cost ?? 0;
      conversions += r.conversions ?? 0;
    }
    googleAds.totalClicks = clicks;
    googleAds.totalImpressions = impressions;
    googleAds.totalCost = cost;
    googleAds.totalConversions = Math.round(conversions);
    googleAds.ctr = impressions > 0 ? fmtPct(clicks / impressions) : "0%";
    googleAds.cpc = clicks > 0 ? fmtCurrency(cost / clicks) : "—";
    googleAds.cpa = conversions > 0 ? fmtCurrency(cost / conversions) : "—";
  }

  const campMap = new Map<string, { clicks: number; impressions: number; cost: number; conversions: number }>();
  for (const r of adsCampaignRows) {
    const name = r.entityName ?? "(unknown)";
    const ex = campMap.get(name);
    if (ex) { ex.clicks += r.clicks ?? 0; ex.impressions += r.impressions ?? 0; ex.cost += r.cost ?? 0; ex.conversions += r.conversions ?? 0; }
    else campMap.set(name, { clicks: r.clicks ?? 0, impressions: r.impressions ?? 0, cost: r.cost ?? 0, conversions: r.conversions ?? 0 });
  }
  const googleAdsCampaigns: SummaryRow[] = Array.from(campMap.entries())
    .sort((a, b) => b[1].cost - a[1].cost)
    .slice(0, TOP_CAMPAIGNS)
    .map(([name, d]) => ({ name, clicks: d.clicks, impressions: d.impressions, cost: d.cost, conversions: d.conversions }));

  const adsSearchTermRows = await prisma.metricSnapshot.findMany({
    where: { brandId, entityType: "google_ads_search_term", date: dateFilter, ...dsFilter },
    select: { entityName: true, clicks: true, impressions: true, cost: true, conversions: true },
  });

  const stMap = new Map<string, { clicks: number; impressions: number; cost: number }>();
  for (const r of adsSearchTermRows) {
    const name = (r.entityName ?? "").toLowerCase();
    if (!name) continue;
    const ex = stMap.get(name);
    if (ex) { ex.clicks += r.clicks ?? 0; ex.impressions += r.impressions ?? 0; ex.cost += r.cost ?? 0; }
    else stMap.set(name, { clicks: r.clicks ?? 0, impressions: r.impressions ?? 0, cost: r.cost ?? 0 });
  }
  const adsTopSearchTerms: SummaryRow[] = Array.from(stMap.entries())
    .sort((a, b) => b[1].clicks - a[1].clicks)
    .slice(0, TOP_SEARCH_TERMS)
    .map(([name, d]) => ({ name, clicks: d.clicks, impressions: d.impressions, cost: d.cost }));
  googleAds.topItems = adsTopSearchTerms;

  // --- Paid vs Organic overlap ---
  const paidOrganicOverlap: OverlapRow[] = [];
  let overlapAvailable = false;
  if (searchConsole.available && stMap.size > 0) {
    overlapAvailable = true;
    for (const [query, scData] of qMap.entries()) {
      const adsData = stMap.get(query.toLowerCase());
      if (adsData) {
        paidOrganicOverlap.push({
          keyword: query,
          scClicks: scData.clicks,
          adsClicks: adsData.clicks,
          adsCost: adsData.cost,
        });
      }
    }
    paidOrganicOverlap.sort((a, b) => (b.scClicks + b.adsClicks) - (a.scClicks + a.adsClicks));
    paidOrganicOverlap.splice(TOP_OVERLAPS);
  }

  // --- Insights ---
  let insights: InsightSummary[] = [];
  try {
    const insightRows = await prisma.insight.findMany({
      where: { brandId, status: { in: ["NEW", "ACKNOWLEDGED"] } },
      select: { title: true, severity: true, category: true, status: true, recommendedAction: true },
      orderBy: { createdAt: "desc" },
      take: TOP_INSIGHTS,
    });
    insights = insightRows.map((r) => ({
      title: r.title,
      severity: r.severity,
      category: r.category,
      status: r.status,
      recommendedAction: r.recommendedAction,
    }));
  } catch {
    // Schema may differ — fail silently
  }

  // --- Rules ---
  let rules: RuleSummary[] = [];
  try {
    const ruleRows = await prisma.rule.findMany({
      where: { brandId, isActive: true },
      select: { name: true, metric: true, dataSourceType: true, isActive: true },
      orderBy: { createdAt: "desc" },
    });
    rules = ruleRows.map((r) => ({
      name: r.name,
      metric: r.metric,
      dataSourceType: r.dataSourceType,
      isActive: r.isActive,
    }));
  } catch {
    // Schema may differ — fail silently
  }

  return {
    brandName,
    brandId,
    startDate: startStr,
    endDate: endStr,
    rangeDays,
    connectedSources,
    missingSources,
    ga4,
    ga4LandingPages,
    searchConsole,
    googleAds,
    googleAdsCampaigns,
    paidOrganicOverlap,
    overlapAvailable,
    insights,
    rules,
  };
}

// ---------------------------------------------------------------------------
// Context formatter — produces a compact text block for the system prompt
// ---------------------------------------------------------------------------

export function formatBrandAnalyticsContext(ctx: BrandAnalyticsContext): string {
  const lines: string[] = [];

  lines.push(`Brand: ${ctx.brandName}`);
  lines.push(`Date range: ${ctx.startDate} to ${ctx.endDate} (${ctx.rangeDays} days)`);
  lines.push(`Connected data sources: ${ctx.connectedSources.join(", ") || "none"}`);
  if (ctx.missingSources.length > 0) {
    lines.push(`Missing data sources: ${ctx.missingSources.join(", ")}`);
  }
  lines.push("");

  // GA4
  lines.push("=== GA4 SUMMARY ===");
  if (!ctx.ga4.available) {
    lines.push("Status: No GA4 data available for this date range.");
  } else {
    lines.push(`Total sessions: ${fmtNum(ctx.ga4.totalSessions!)}`);
    lines.push(`Total users (sum of daily): ${fmtNum(ctx.ga4.totalUsers!)}`);
    lines.push(`Engaged sessions: ${fmtNum(ctx.ga4.totalEngagedSessions!)}`);
    lines.push(`Key events: ${fmtNum(ctx.ga4.totalKeyEvents!)}`);
    if (ctx.ga4.weeklyTrend && ctx.ga4.weeklyTrend.length > 0) {
      lines.push("Sessions trend (weekly):");
      for (const w of ctx.ga4.weeklyTrend) {
        lines.push(`  Week of ${w.weekStart}: ${fmtNum(w.value)} sessions`);
      }
    }
  }
  if (ctx.ga4LandingPages.length > 0) {
    lines.push(`Top ${ctx.ga4LandingPages.length} landing pages by sessions:`);
    for (let i = 0; i < ctx.ga4LandingPages.length; i++) {
      const p = ctx.ga4LandingPages[i];
      lines.push(`  ${i + 1}. ${p.name} — ${fmtNum(p.sessions!)} sessions`);
    }
  }
  lines.push("");

  // Search Console
  lines.push("=== SEARCH CONSOLE SUMMARY ===");
  if (!ctx.searchConsole.available) {
    lines.push("Status: No Search Console data available for this date range.");
  } else {
    lines.push(`Total clicks: ${fmtNum(ctx.searchConsole.totalClicks!)}`);
    lines.push(`Total impressions: ${fmtNum(ctx.searchConsole.totalImpressions!)}`);
    lines.push(`Average CTR: ${ctx.searchConsole.ctr}`);
    if (ctx.searchConsole.weeklyTrend && ctx.searchConsole.weeklyTrend.length > 0) {
      lines.push("Clicks trend (weekly):");
      for (const w of ctx.searchConsole.weeklyTrend) {
        lines.push(`  Week of ${w.weekStart}: ${fmtNum(w.value)} clicks`);
      }
    }
    if (ctx.searchConsole.topItems && ctx.searchConsole.topItems.length > 0) {
      lines.push(`Top ${ctx.searchConsole.topItems.length} organic queries by clicks:`);
      for (let i = 0; i < ctx.searchConsole.topItems.length; i++) {
        const q = ctx.searchConsole.topItems[i];
        lines.push(`  ${i + 1}. "${q.name}" — ${fmtNum(q.clicks!)} clicks, ${fmtNum(q.impressions!)} impressions`);
      }
    }
  }
  lines.push("");

  // Google Ads
  lines.push("=== GOOGLE ADS SUMMARY ===");
  if (!ctx.googleAds.available) {
    lines.push("Status: No Google Ads data imported. Campaign and search term data is unavailable.");
  } else {
    lines.push(`Total spend: ${fmtCurrency(ctx.googleAds.totalCost!)}`);
    lines.push(`Total clicks: ${fmtNum(ctx.googleAds.totalClicks!)}`);
    lines.push(`Total impressions: ${fmtNum(ctx.googleAds.totalImpressions!)}`);
    lines.push(`Conversions: ${fmtNum(ctx.googleAds.totalConversions!)}`);
    lines.push(`CTR: ${ctx.googleAds.ctr}`);
    lines.push(`Avg CPC: ${ctx.googleAds.cpc}`);
    lines.push(`CPA: ${ctx.googleAds.cpa}`);
    if (ctx.googleAdsCampaigns.length > 0) {
      lines.push(`Top ${ctx.googleAdsCampaigns.length} campaigns by spend:`);
      for (let i = 0; i < ctx.googleAdsCampaigns.length; i++) {
        const c = ctx.googleAdsCampaigns[i];
        lines.push(`  ${i + 1}. ${c.name} — ${fmtCurrency(c.cost!)} spend, ${fmtNum(c.clicks!)} clicks, ${fmtNum(c.conversions!)} conversions`);
      }
    }
    if (ctx.googleAds.topItems && ctx.googleAds.topItems.length > 0) {
      lines.push(`Top ${ctx.googleAds.topItems.length} search terms by clicks:`);
      for (let i = 0; i < ctx.googleAds.topItems.length; i++) {
        const t = ctx.googleAds.topItems[i];
        lines.push(`  ${i + 1}. "${t.name}" — ${fmtNum(t.clicks!)} clicks, ${fmtCurrency(t.cost!)} cost`);
      }
    }
  }
  lines.push("");

  // Paid vs Organic overlap
  lines.push("=== PAID VS ORGANIC OVERLAP ===");
  if (!ctx.overlapAvailable) {
    lines.push("Status: Overlap analysis unavailable (requires both Search Console and Google Ads search term data).");
  } else if (ctx.paidOrganicOverlap.length === 0) {
    lines.push("No overlapping keywords found between paid search terms and organic queries.");
  } else {
    lines.push(`Top ${ctx.paidOrganicOverlap.length} overlapping keywords:`);
    for (let i = 0; i < ctx.paidOrganicOverlap.length; i++) {
      const o = ctx.paidOrganicOverlap[i];
      lines.push(`  ${i + 1}. "${o.keyword}" — SC: ${fmtNum(o.scClicks)} clicks, Ads: ${fmtNum(o.adsClicks)} clicks (${fmtCurrency(o.adsCost)} spend)`);
    }
  }
  lines.push("");

  // Insights
  lines.push("=== RECENT INSIGHTS ===");
  if (ctx.insights.length === 0) {
    lines.push("No active insights available.");
  } else {
    for (let i = 0; i < ctx.insights.length; i++) {
      const ins = ctx.insights[i];
      lines.push(`  ${i + 1}. [${ins.severity}] ${ins.title} — ${ins.recommendedAction}`);
    }
  }
  lines.push("");

  // Rules
  lines.push("=== ACTIVE RULES ===");
  if (ctx.rules.length === 0) {
    lines.push("No active rules configured.");
  } else {
    for (let i = 0; i < ctx.rules.length; i++) {
      const r = ctx.rules[i];
      lines.push(`  ${i + 1}. "${r.name}" — monitors ${r.metric} on ${r.dataSourceType}`);
    }
  }

  return lines.join("\n");
}
