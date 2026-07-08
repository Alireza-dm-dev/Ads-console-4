/**
 * Rule-based insight engine.
 *
 * Compares current-period metric aggregates against previous-period aggregates
 * for GA4, Search Console, and Google Ads. Produces prioritized, actionable
 * insight cards — no AI/LLM calls, no mock data.
 */
import { prisma } from "@/lib/prisma";
import type { InsightPromptCardData, InsightPrioritySeverity } from "../mock-data";
import { getComparisonDateRanges } from "../utils/date-ranges";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface PeriodTotals {
  ga4: { users: number; sessions: number; engagedSessions: number; conversions: number; days: number };
  sc: { clicks: number; impressions: number; days: number };
  ads: { clicks: number; impressions: number; cost: number; conversions: number; days: number };
}

interface RawInsight {
  title: string;
  explanation: string;
  severity: InsightPrioritySeverity;
  recommendedAction: string;
  relatedPlatform: string;
  relatedMetric: string;
  priority: number;
  period: string;
  periodDays: number;
}

// ---------------------------------------------------------------------------
// Data fetching
// ---------------------------------------------------------------------------

async function fetchPeriodTotals(
  brandId: string,
  dateRange: { gte: Date; lte: Date },
  activeDataSourceIds: string[],
): Promise<PeriodTotals> {
  const dsFilter = { dataSourceId: { in: activeDataSourceIds } };

  const [ga4Rows, scRows, adsRows] = await Promise.all([
    prisma.metricSnapshot.aggregate({
      where: { brandId, entityType: "ga4_property_day", date: dateRange, ...dsFilter },
      _sum: { users: true, sessions: true, engagedSessions: true, conversions: true },
      _count: true,
    }),
    prisma.metricSnapshot.aggregate({
      where: { brandId, entityType: "search_console_property_day", date: dateRange, ...dsFilter },
      _sum: { clicks: true, impressions: true },
      _count: true,
    }),
    prisma.metricSnapshot.aggregate({
      where: { brandId, entityType: "google_ads_campaign", date: dateRange, ...dsFilter },
      _sum: { clicks: true, impressions: true, cost: true, conversions: true },
      _count: true,
    }),
  ]);

  return {
    ga4: {
      users: ga4Rows._sum.users ?? 0,
      sessions: ga4Rows._sum.sessions ?? 0,
      engagedSessions: ga4Rows._sum.engagedSessions ?? 0,
      conversions: ga4Rows._sum.conversions ?? 0,
      days: ga4Rows._count,
    },
    sc: {
      clicks: scRows._sum.clicks ?? 0,
      impressions: scRows._sum.impressions ?? 0,
      days: scRows._count,
    },
    ads: {
      clicks: adsRows._sum.clicks ?? 0,
      impressions: adsRows._sum.impressions ?? 0,
      cost: adsRows._sum.cost ?? 0,
      conversions: adsRows._sum.conversions ?? 0,
      days: adsRows._count,
    },
  };
}

// ---------------------------------------------------------------------------
// Change calculation
// ---------------------------------------------------------------------------

function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return current > 0 ? 100 : null;
  return ((current - previous) / previous) * 100;
}

function fmtPct(v: number): string {
  const sign = v > 0 ? "+" : "";
  return `${sign}${v.toFixed(1)}%`;
}

function fmtNum(v: number): string {
  return Math.round(v).toLocaleString("en-US");
}

// ---------------------------------------------------------------------------
// Rule engine
// ---------------------------------------------------------------------------

function generateInsights(
  current: PeriodTotals,
  previous: PeriodTotals,
  periodLabel: string,
  periodShortLabel: string,
  periodDays: number,
): RawInsight[] {
  const insights: RawInsight[] = [];
  const p = { period: periodShortLabel, periodDays };

  // --- GA4 insights ---
  if (current.ga4.days > 0 && previous.ga4.days > 0) {
    const userChange = pctChange(current.ga4.users, previous.ga4.users);
    const convChange = pctChange(current.ga4.conversions, previous.ga4.conversions);
    const engRate = current.ga4.sessions > 0 ? current.ga4.engagedSessions / current.ga4.sessions : 0;
    const prevEngRate = previous.ga4.sessions > 0 ? previous.ga4.engagedSessions / previous.ga4.sessions : 0;
    const engRateChangePts = (engRate - prevEngRate) * 100;

    if (userChange !== null && userChange < -20 && current.ga4.users > 10) {
      insights.push({
        ...p,
        title: `Active users dropped ${fmtPct(userChange)}`,
        explanation: `${periodLabel}: active users went from ${fmtNum(previous.ga4.users)} to ${fmtNum(current.ga4.users)}. This is a significant decline that may indicate a traffic source issue, seasonal shift, or technical problem.`,
        severity: Math.abs(userChange) > 40 ? "critical" : "warning",
        recommendedAction: "Check GA4 traffic acquisition to identify which source/medium lost the most users. Verify no site errors or indexing issues.",
        relatedPlatform: "GA4",
        relatedMetric: "Active users",
        priority: 90,
      });
    } else if (userChange !== null && userChange > 20 && current.ga4.users > 10) {
      insights.push({
        ...p,
        title: `Active users grew ${fmtPct(userChange)}`,
        explanation: `${periodLabel}: active users went from ${fmtNum(previous.ga4.users)} to ${fmtNum(current.ga4.users)}.`,
        severity: "info",
        recommendedAction: "Check which traffic sources drove the growth and consider scaling those channels.",
        relatedPlatform: "GA4",
        relatedMetric: "Active users",
        priority: 30,
      });
    }

    if (convChange !== null && convChange < -20 && current.ga4.conversions > 2) {
      const trafficDown = userChange !== null && userChange < -10;
      insights.push({
        ...p,
        title: `Key events dropped ${fmtPct(convChange)}`,
        explanation: `${periodLabel}: key events fell from ${fmtNum(previous.ga4.conversions)} to ${fmtNum(current.ga4.conversions)}.${trafficDown ? " Traffic also declined — the conversion drop may be volume-driven." : " Traffic held steady, suggesting a conversion rate issue."}`,
        severity: "critical",
        recommendedAction: trafficDown
          ? "Address the traffic decline first — conversions may recover with volume."
          : "Review landing pages, forms, and conversion funnels for issues.",
        relatedPlatform: "GA4",
        relatedMetric: "Key events",
        priority: 95,
      });
    }

    if (Math.abs(engRateChangePts) > 5 && current.ga4.sessions > 20) {
      const direction = engRateChangePts > 0 ? "improved" : "declined";
      insights.push({
        ...p,
        title: `Engagement rate ${direction} by ${Math.abs(engRateChangePts).toFixed(1)} pts`,
        explanation: `${periodLabel}: engagement rate moved from ${(prevEngRate * 100).toFixed(1)}% to ${(engRate * 100).toFixed(1)}%.`,
        severity: engRateChangePts < -5 ? "warning" : "info",
        recommendedAction: engRateChangePts < 0
          ? "Investigate traffic quality — are new visitors bouncing quickly? Check for page speed or relevance issues."
          : "The audience quality is improving. Identify what changed and sustain it.",
        relatedPlatform: "GA4",
        relatedMetric: "Engagement rate",
        priority: engRateChangePts < -5 ? 70 : 25,
      });
    }
  }

  // --- Search Console insights ---
  if (current.sc.days > 0 && previous.sc.days > 0) {
    const clickChange = pctChange(current.sc.clicks, previous.sc.clicks);
    const imprChange = pctChange(current.sc.impressions, previous.sc.impressions);
    const ctr = current.sc.impressions > 0 ? current.sc.clicks / current.sc.impressions : 0;
    const prevCtr = previous.sc.impressions > 0 ? previous.sc.clicks / previous.sc.impressions : 0;
    const ctrChangePts = (ctr - prevCtr) * 100;

    if (clickChange !== null && clickChange < -15 && current.sc.clicks > 5) {
      insights.push({
        ...p,
        title: `Organic clicks dropped ${fmtPct(clickChange)}`,
        explanation: `${periodLabel}: organic clicks went from ${fmtNum(previous.sc.clicks)} to ${fmtNum(current.sc.clicks)}.`,
        severity: Math.abs(clickChange) > 30 ? "critical" : "warning",
        recommendedAction: "Check Search Console for ranking drops, lost pages, or indexing issues.",
        relatedPlatform: "Search Console",
        relatedMetric: "Organic clicks",
        priority: 80,
      });
    } else if (clickChange !== null && clickChange > 20 && current.sc.clicks > 5) {
      insights.push({
        ...p,
        title: `Organic clicks grew ${fmtPct(clickChange)}`,
        explanation: `${periodLabel}: organic clicks went from ${fmtNum(previous.sc.clicks)} to ${fmtNum(current.sc.clicks)}.`,
        severity: "info",
        recommendedAction: "Identify which queries/pages drove the growth and create more content targeting similar topics.",
        relatedPlatform: "Search Console",
        relatedMetric: "Organic clicks",
        priority: 35,
      });
    }

    if (imprChange !== null && imprChange > 20 && clickChange !== null && clickChange < 5 && current.sc.impressions > 50) {
      insights.push({
        ...p,
        title: "Impressions up but clicks flat — CTR opportunity",
        explanation: `${periodLabel}: impressions grew ${fmtPct(imprChange)} but clicks only changed ${fmtPct(clickChange)}. More people are seeing your pages in search but not clicking.`,
        severity: "warning",
        recommendedAction: "Improve title tags and meta descriptions for high-impression pages. Test more compelling, specific copy.",
        relatedPlatform: "Search Console",
        relatedMetric: "CTR",
        priority: 75,
      });
    }

    if (Math.abs(ctrChangePts) > 1 && current.sc.impressions > 50) {
      if (ctrChangePts < -1) {
        insights.push({
          ...p,
          title: `Organic CTR declined by ${Math.abs(ctrChangePts).toFixed(1)} pts`,
          explanation: `${periodLabel}: CTR moved from ${(prevCtr * 100).toFixed(1)}% to ${(ctr * 100).toFixed(1)}%. Ranking changes, richer SERP features, or competitor snippets may be stealing clicks.`,
          severity: "warning",
          recommendedAction: "Review top queries in Search Console. Update title tags and meta descriptions for pages with high impressions but low CTR.",
          relatedPlatform: "Search Console",
          relatedMetric: "CTR",
          priority: 65,
        });
      }
    }
  }

  // --- Google Ads insights ---
  if (current.ads.days > 0 && previous.ads.days > 0) {
    const costChange = pctChange(current.ads.cost, previous.ads.cost);
    const adsConvChange = pctChange(current.ads.conversions, previous.ads.conversions);
    const cpa = current.ads.conversions > 0 ? current.ads.cost / current.ads.conversions : 0;
    const prevCpa = previous.ads.conversions > 0 ? previous.ads.cost / previous.ads.conversions : 0;
    const cpaChange = pctChange(cpa, prevCpa);

    if (costChange !== null && costChange > 20 && adsConvChange !== null && adsConvChange < 5 && current.ads.cost > 10) {
      insights.push({
        ...p,
        title: "Ad spend up but conversions flat",
        explanation: `${periodLabel}: spend increased ${fmtPct(costChange)} but conversions only changed ${adsConvChange !== null ? fmtPct(adsConvChange) : "N/A"}. Cost efficiency is declining.`,
        severity: "critical",
        recommendedAction: "Review campaign budgets and bidding strategies. Check for low-performing campaigns or keywords draining budget.",
        relatedPlatform: "Google Ads",
        relatedMetric: "Cost / Conversion",
        priority: 92,
      });
    }

    if (cpaChange !== null && cpaChange > 30 && current.ads.conversions > 2) {
      insights.push({
        ...p,
        title: `Cost per conversion increased ${fmtPct(cpaChange)}`,
        explanation: `${periodLabel}: CPA went from $${Math.round(prevCpa)} to $${Math.round(cpa)}.`,
        severity: "warning",
        recommendedAction: "Review keyword bids, quality scores, and landing page relevance. Consider pausing high-CPA keywords.",
        relatedPlatform: "Google Ads",
        relatedMetric: "Cost / Conversion",
        priority: 78,
      });
    } else if (cpaChange !== null && cpaChange < -20 && current.ads.conversions > 2) {
      insights.push({
        ...p,
        title: `Cost per conversion improved ${fmtPct(cpaChange)}`,
        explanation: `${periodLabel}: CPA went from $${Math.round(prevCpa)} to $${Math.round(cpa)}.`,
        severity: "info",
        recommendedAction: "Good trend. Consider scaling budget for efficient campaigns.",
        relatedPlatform: "Google Ads",
        relatedMetric: "Cost / Conversion",
        priority: 20,
      });
    }

    if (current.ads.cost > 50 && current.ads.conversions === 0 && current.ads.days >= 3) {
      insights.push({
        ...p,
        title: `$${fmtNum(current.ads.cost)} spent with zero conversions`,
        explanation: `${periodLabel}: ${fmtNum(current.ads.clicks)} clicks at $${fmtNum(current.ads.cost)} total spend generated no conversions.`,
        severity: "critical",
        recommendedAction: "Pause underperforming campaigns. Check landing pages, conversion tracking setup, and keyword relevance.",
        relatedPlatform: "Google Ads",
        relatedMetric: "Conversions",
        priority: 98,
      });
    }
  }

  // --- Cross-channel insights ---
  if (current.ga4.days > 0 && current.sc.days > 0) {
    const scClickChange = pctChange(current.sc.clicks, previous.sc.clicks);
    const ga4UserChange = pctChange(current.ga4.users, previous.ga4.users);

    if (scClickChange !== null && scClickChange > 15 && ga4UserChange !== null && ga4UserChange < 5 && current.sc.clicks > 10) {
      insights.push({
        ...p,
        title: "Organic clicks up but GA4 users not following",
        explanation: `${periodLabel}: SC organic clicks grew ${fmtPct(scClickChange)} but GA4 active users only changed ${fmtPct(ga4UserChange)}. There may be a tracking gap, redirect issue, or slow page that loses visitors before GA4 fires.`,
        severity: "warning",
        recommendedAction: "Check landing pages for slow load times, broken redirects, or missing GA4 tracking code.",
        relatedPlatform: "Cross-channel",
        relatedMetric: "Organic clicks vs Users",
        priority: 72,
      });
    }
  }

  if (current.ads.days > 0 && current.ga4.days > 0) {
    const adsCostChange = pctChange(current.ads.cost, previous.ads.cost);
    const ga4ConvChange = pctChange(current.ga4.conversions, previous.ga4.conversions);

    if (adsCostChange !== null && adsCostChange > 20 && ga4ConvChange !== null && ga4ConvChange < 0 && current.ads.cost > 10) {
      insights.push({
        ...p,
        title: "Ad spend increasing but overall conversions declining",
        explanation: `${periodLabel}: ad spend grew ${fmtPct(adsCostChange)} but GA4 key events dropped ${fmtPct(ga4ConvChange)}. Paid traffic may not be converting, or organic/direct conversions are falling.`,
        severity: "critical",
        recommendedAction: "Compare paid vs organic conversion paths. Check if paid traffic lands on high-converting pages.",
        relatedPlatform: "Cross-channel",
        relatedMetric: "Spend vs Key events",
        priority: 88,
      });
    }
  }

  return insights;
}

// ---------------------------------------------------------------------------
// Search Console query-level mover analysis
// ---------------------------------------------------------------------------

const SC_QUERY_DAY_ENTITY_TYPE = "search_console_query_day";

interface QueryAgg {
  clicks: number;
  impressions: number;
  positionSum: number;
  positionCount: number;
}

interface QueryMover {
  query: string;
  currentVal: number;
  previousVal: number;
  delta: number;
}

interface QueryMovers {
  clickIncrease: QueryMover | null;
  clickDecrease: QueryMover | null;
  impressionIncrease: QueryMover | null;
  impressionDecrease: QueryMover | null;
  /** Negative delta = position number went down = better rank. */
  positionImprovement: QueryMover | null;
  /** Positive delta = position number went up = worse rank. */
  positionDecline: QueryMover | null;
}

function aggregateQueryRows(
  rows: { entityName: string | null; clicks: number | null; impressions: number | null; averagePosition: number | null }[],
): Map<string, QueryAgg> {
  const map = new Map<string, QueryAgg>();
  for (const row of rows) {
    const query = row.entityName?.trim();
    if (!query) continue;
    const existing = map.get(query);
    if (existing) {
      existing.clicks += row.clicks ?? 0;
      existing.impressions += row.impressions ?? 0;
      if (row.averagePosition != null) {
        existing.positionSum += row.averagePosition;
        existing.positionCount++;
      }
    } else {
      map.set(query, {
        clicks: row.clicks ?? 0,
        impressions: row.impressions ?? 0,
        positionSum: row.averagePosition ?? 0,
        positionCount: row.averagePosition != null ? 1 : 0,
      });
    }
  }
  return map;
}

const NULL_MOVERS: QueryMovers = {
  clickIncrease: null, clickDecrease: null,
  impressionIncrease: null, impressionDecrease: null,
  positionImprovement: null, positionDecline: null,
};

async function fetchQueryMovers(
  brandId: string,
  periodDays: number,
  activeDataSourceIds: string[],
): Promise<QueryMovers> {
  const { current, previous } = getComparisonDateRanges(periodDays);
  const dsFilter = { dataSourceId: { in: activeDataSourceIds } };
  const select = { entityName: true, clicks: true, impressions: true, averagePosition: true } as const;

  const [currentRows, previousRows] = await Promise.all([
    prisma.metricSnapshot.findMany({
      where: { brandId, entityType: SC_QUERY_DAY_ENTITY_TYPE, date: current, ...dsFilter },
      select,
    }),
    prisma.metricSnapshot.findMany({
      where: { brandId, entityType: SC_QUERY_DAY_ENTITY_TYPE, date: previous, ...dsFilter },
      select,
    }),
  ]);

  if (currentRows.length === 0 || previousRows.length === 0) return NULL_MOVERS;

  const currentAgg = aggregateQueryRows(currentRows);
  const previousAgg = aggregateQueryRows(previousRows);

  // Only compare queries that appeared in both periods.
  const commonQueries = [...currentAgg.keys()].filter((q) => previousAgg.has(q));
  if (commonQueries.length === 0) return NULL_MOVERS;

  let clickIncrease: QueryMover | null = null;
  let clickDecrease: QueryMover | null = null;
  let impressionIncrease: QueryMover | null = null;
  let impressionDecrease: QueryMover | null = null;
  let positionImprovement: QueryMover | null = null;
  let positionDecline: QueryMover | null = null;

  for (const query of commonQueries) {
    const cur = currentAgg.get(query)!;
    const prev = previousAgg.get(query)!;

    const clickDelta = cur.clicks - prev.clicks;
    if (!clickIncrease || clickDelta > clickIncrease.delta) {
      clickIncrease = { query, currentVal: cur.clicks, previousVal: prev.clicks, delta: clickDelta };
    }
    if (!clickDecrease || clickDelta < clickDecrease.delta) {
      clickDecrease = { query, currentVal: cur.clicks, previousVal: prev.clicks, delta: clickDelta };
    }

    const imprDelta = cur.impressions - prev.impressions;
    if (!impressionIncrease || imprDelta > impressionIncrease.delta) {
      impressionIncrease = { query, currentVal: cur.impressions, previousVal: prev.impressions, delta: imprDelta };
    }
    if (!impressionDecrease || imprDelta < impressionDecrease.delta) {
      impressionDecrease = { query, currentVal: cur.impressions, previousVal: prev.impressions, delta: imprDelta };
    }

    if (cur.positionCount > 0 && prev.positionCount > 0) {
      const curPos = cur.positionSum / cur.positionCount;
      const prevPos = prev.positionSum / prev.positionCount;
      const posDelta = curPos - prevPos;
      // Negative delta = position number fell = ranking improved.
      if (!positionImprovement || posDelta < positionImprovement.delta) {
        positionImprovement = { query, currentVal: curPos, previousVal: prevPos, delta: posDelta };
      }
      // Positive delta = position number rose = ranking declined.
      if (!positionDecline || posDelta > positionDecline.delta) {
        positionDecline = { query, currentVal: curPos, previousVal: prevPos, delta: posDelta };
      }
    }
  }

  // Suppress zero-delta entries — no real change to surface.
  if (clickIncrease && clickIncrease.delta <= 0) clickIncrease = null;
  if (clickDecrease && clickDecrease.delta >= 0) clickDecrease = null;
  if (impressionIncrease && impressionIncrease.delta <= 0) impressionIncrease = null;
  if (impressionDecrease && impressionDecrease.delta >= 0) impressionDecrease = null;
  if (positionImprovement && positionImprovement.delta >= 0) positionImprovement = null;
  if (positionDecline && positionDecline.delta <= 0) positionDecline = null;

  return { clickIncrease, clickDecrease, impressionIncrease, impressionDecrease, positionImprovement, positionDecline };
}

function buildQueryMoverInsights(movers30d: QueryMovers, movers7d: QueryMovers): RawInsight[] {
  const insights: RawInsight[] = [];
  const p30 = { period: "Last 30 days", periodDays: 30 };
  const p7 = { period: "Last 7 days", periodDays: 7 };

  if (movers30d.clickIncrease) {
    const m = movers30d.clickIncrease;
    insights.push({
      ...p30,
      title: `"${m.query}" gained +${fmtNum(m.delta)} organic clicks`,
      explanation: `Last 30 days vs previous 30 days: clicks for this query grew from ${fmtNum(m.previousVal)} to ${fmtNum(m.currentVal)}. It is gaining traction and may be worth expanding with supporting content.`,
      severity: "info",
      recommendedAction: "Create supporting content or strengthen internal links to the ranking page for this query.",
      relatedPlatform: "Search Console",
      relatedMetric: "Top query clicks gain",
      priority: 30,
    });
  }

  if (movers30d.clickDecrease) {
    const m = movers30d.clickDecrease;
    const absDelta = Math.abs(m.delta);
    insights.push({
      ...p30,
      title: `"${m.query}" lost ${fmtNum(absDelta)} organic clicks`,
      explanation: `Last 30 days vs previous 30 days: clicks for this query fell from ${fmtNum(m.previousVal)} to ${fmtNum(m.currentVal)}. A ranking drop or competitor improvement may be the cause.`,
      severity: absDelta > 200 ? "critical" : "warning",
      recommendedAction: "Check the ranking page for freshness, update the title and meta description, and review competitor content.",
      relatedPlatform: "Search Console",
      relatedMetric: "Top query clicks loss",
      priority: absDelta > 200 ? 72 : 60,
    });
  }

  if (movers7d.impressionIncrease) {
    const m = movers7d.impressionIncrease;
    insights.push({
      ...p7,
      title: `"${m.query}" impressions up +${fmtNum(m.delta)} this week`,
      explanation: `Last 7 days vs previous 7 days: impressions for this query rose from ${fmtNum(m.previousVal)} to ${fmtNum(m.currentVal)}. Growing search demand — clicks may not yet have followed.`,
      severity: "info",
      recommendedAction: "Improve the title tag and meta description for the ranking page to convert rising impressions into clicks.",
      relatedPlatform: "Search Console",
      relatedMetric: "Top query impressions gain 7d",
      priority: 28,
    });
  }

  if (movers7d.impressionDecrease) {
    const m = movers7d.impressionDecrease;
    insights.push({
      ...p7,
      title: `"${m.query}" impressions dropped ${fmtNum(Math.abs(m.delta))} this week`,
      explanation: `Last 7 days vs previous 7 days: impressions fell from ${fmtNum(m.previousVal)} to ${fmtNum(m.currentVal)}. Reduced visibility may signal a ranking loss.`,
      severity: "warning",
      recommendedAction: "Check for indexing issues or ranking drops in Search Console. Verify the page is crawlable.",
      relatedPlatform: "Search Console",
      relatedMetric: "Top query impressions loss 7d",
      priority: 58,
    });
  }

  if (movers30d.impressionIncrease) {
    const m = movers30d.impressionIncrease;
    insights.push({
      ...p30,
      title: `"${m.query}" impressions up +${fmtNum(m.delta)} in 30 days`,
      explanation: `Last 30 days vs previous 30 days: impressions grew from ${fmtNum(m.previousVal)} to ${fmtNum(m.currentVal)}. Search demand is expanding for this query.`,
      severity: "info",
      recommendedAction: "Strengthen the page with supporting content and internal links to build on this visibility gain.",
      relatedPlatform: "Search Console",
      relatedMetric: "Top query impressions gain 30d",
      priority: 27,
    });
  }

  if (movers30d.impressionDecrease) {
    const m = movers30d.impressionDecrease;
    insights.push({
      ...p30,
      title: `"${m.query}" impressions down ${fmtNum(Math.abs(m.delta))} in 30 days`,
      explanation: `Last 30 days vs previous 30 days: impressions fell from ${fmtNum(m.previousVal)} to ${fmtNum(m.currentVal)}. The page is appearing less often in search results.`,
      severity: "warning",
      recommendedAction: "Audit the page for thin content or technical issues. Review which competitors have moved above it in search results.",
      relatedPlatform: "Search Console",
      relatedMetric: "Top query impressions loss 30d",
      priority: 56,
    });
  }

  if (movers30d.positionImprovement) {
    const m = movers30d.positionImprovement;
    insights.push({
      ...p30,
      title: `"${m.query}" improved from position ${m.previousVal.toFixed(1)} → ${m.currentVal.toFixed(1)}`,
      explanation: `Last 30 days vs previous 30 days: average position improved by ${Math.abs(m.delta).toFixed(1)} places. The page is ranking much closer to the top of search results.`,
      severity: "info",
      recommendedAction: "Capitalise on this ranking gain by updating the title tag and meta description to increase CTR from the higher position.",
      relatedPlatform: "Search Console",
      relatedMetric: "Top query position gain",
      priority: 32,
    });
  }

  if (movers30d.positionDecline) {
    const m = movers30d.positionDecline;
    insights.push({
      ...p30,
      title: `"${m.query}" fell from position ${m.previousVal.toFixed(1)} → ${m.currentVal.toFixed(1)}`,
      explanation: `Last 30 days vs previous 30 days: average position dropped by ${m.delta.toFixed(1)} places. Clicks and impressions are likely to follow.`,
      severity: m.delta > 5 ? "critical" : "warning",
      recommendedAction: "Review the page for content freshness and lost backlinks. Check whether competitors have published stronger pages for this query.",
      relatedPlatform: "Search Console",
      relatedMetric: "Top query position loss",
      priority: m.delta > 5 ? 74 : 62,
    });
  }

  return insights;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

const MAX_CARDS = 14;
const PERIODS: { days: number; label: string; shortLabel: string }[] = [
  { days: 7, label: "Last 7 days vs previous 7 days", shortLabel: "Last 7 days" },
  { days: 30, label: "Last 30 days vs previous 30 days", shortLabel: "Last 30 days" },
  { days: 90, label: "Last 90 days vs previous 90 days", shortLabel: "Last 90 days" },
];

export async function generateDashboardInsights(
  brandId: string,
): Promise<InsightPromptCardData[]> {
  const activeDataSourceIds = await prisma.dataSource.findMany({
    where: { brandId, isActive: true },
    select: { id: true },
  }).then((rows) => rows.map((r) => r.id));

  if (activeDataSourceIds.length === 0) return [];

  const allInsights: RawInsight[] = [];

  for (const period of PERIODS) {
    const { current, previous } = getComparisonDateRanges(period.days);

    const [currentTotals, previousTotals] = await Promise.all([
      fetchPeriodTotals(brandId, current, activeDataSourceIds),
      fetchPeriodTotals(brandId, previous, activeDataSourceIds),
    ]);

    const periodInsights = generateInsights(currentTotals, previousTotals, period.label, period.shortLabel, period.days);
    allInsights.push(...periodInsights);
  }

  const [movers7d, movers30d] = await Promise.all([
    fetchQueryMovers(brandId, 7, activeDataSourceIds),
    fetchQueryMovers(brandId, 30, activeDataSourceIds),
  ]);
  allInsights.push(...buildQueryMoverInsights(movers30d, movers7d));

  // Deduplicate by metric — keep highest priority per metric
  const byMetric = new Map<string, RawInsight>();
  for (const insight of allInsights) {
    const key = `${insight.relatedPlatform}:${insight.relatedMetric}`;
    const existing = byMetric.get(key);
    if (!existing || insight.priority > existing.priority) {
      byMetric.set(key, insight);
    }
  }

  const ranked = Array.from(byMetric.values())
    .sort((a, b) => b.priority - a.priority)
    .slice(0, MAX_CARDS);

  return ranked.map((ins, i) => ({
    id: `insight-${i}`,
    title: ins.title,
    explanation: ins.explanation,
    severity: ins.severity,
    recommendedAction: ins.recommendedAction,
    relatedPlatform: ins.relatedPlatform,
    relatedMetric: ins.relatedMetric,
    period: ins.period,
    periodDays: ins.periodDays,
  }));
}
