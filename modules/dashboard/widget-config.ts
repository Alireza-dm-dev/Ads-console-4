/**
 * Dashboard widget registry — the single source of truth the dashboard
 * renders from.
 *
 * `WidgetRenderer` (and the section grouping in `DashboardShell`) read this
 * array, not hardcoded JSX per section: filter by `visible`, group by
 * `section`, sort by `order`, and switch on `type` to pick a render
 * component. The shape mirrors the `Dashboard` / `DashboardWidget` Prisma
 * tables closely enough that a later stage can replace this static array
 * with a database query for a user's saved layout — `WidgetRenderer` and the
 * widgets underneath it would not need to change.
 *
 * `mockDataKey` resolves into the matching export in `mock-data.ts`. Metric
 * and insight cards reuse the keys of `mockMetricCards` / `mockInsightCards`
 * directly so the mapping below stays in lockstep with the data automatically.
 */

import { mockInsightCards, mockMetricCards } from "./mock-data";
import type { DashboardWidgetConfig } from "./types";

const firstGlanceHeader: DashboardWidgetConfig = {
  id: "section-header-first-glance",
  title: "First glance summary",
  description: "Headline metrics across Google Ads, GA4, and Search Console for the selected date range.",
  type: "section_header",
  section: "first-glance",
  order: 0,
  visible: true,
  size: "full",
};

const DEFAULT_VISIBLE_ORDER: { mockDataKey: string; title?: string; widgetId?: string }[] = [
  { mockDataKey: "newUsers" },
  { mockDataKey: "activeUsers" },
  { mockDataKey: "engagementRate" },
  { mockDataKey: "engagedSessions" },
  { mockDataKey: "organicClicks" },
  { mockDataKey: "clicks" },
  { mockDataKey: "ga4Users", title: "Avg. daily users", widgetId: "avg-daily-users" },
  { mockDataKey: "keyEvents" },
  { mockDataKey: "conversions" },
  { mockDataKey: "spend" },
  { mockDataKey: "costPerConversion", title: "Cost per conversion" },
];

const defaultVisibleKeys = new Set(DEFAULT_VISIBLE_ORDER.map((d) => d.mockDataKey));

const firstGlanceMetricWidgets: DashboardWidgetConfig[] = [
  ...DEFAULT_VISIBLE_ORDER.map((entry, index) => {
    const metric = mockMetricCards[entry.mockDataKey];
    return {
      id: entry.widgetId ? `metric-${entry.widgetId}` : `metric-${metric.id}`,
      title: entry.title ?? metric.title,
      description: `${entry.title ?? metric.title}, compared to the previous period.`,
      type: "metric_card" as const,
      source: metric.source as DashboardWidgetConfig["source"],
      section: "first-glance" as const,
      order: index + 1,
      visible: true,
      size: "sm" as const,
      mockDataKey: entry.mockDataKey,
    };
  }),
  ...Object.entries(mockMetricCards)
    .filter(([key]) => !defaultVisibleKeys.has(key))
    .map(([mockDataKey, metric], index) => ({
      id: `metric-${metric.id}`,
      title: metric.title,
      description: `${metric.title}, compared to the previous period.`,
      type: "metric_card" as const,
      source: metric.source as DashboardWidgetConfig["source"],
      section: "first-glance" as const,
      order: DEFAULT_VISIBLE_ORDER.length + index + 1,
      visible: false,
      size: "sm" as const,
      mockDataKey,
    })),
];

const aiInsightsHeader: DashboardWidgetConfig = {
  id: "section-header-ai-insights",
  title: "Performance insights",
  description:
    "Key changes across GA4, Search Console, and Google Ads — comparing recent periods against previous equivalents.",
  type: "section_header",
  section: "ai-insights",
  order: 0,
  visible: true,
  size: "full",
};

const aiInsightWidgets: DashboardWidgetConfig[] = Object.entries(mockInsightCards).map(
  ([mockDataKey, insight], index) => ({
    id: `insight-${insight.id}`,
    title: insight.title,
    description: insight.explanation,
    type: "insight_card",
    source: "AI",
    section: "ai-insights",
    order: index + 1,
    visible: true,
    size: "md",
    mockDataKey,
  }),
);

const googleAdsHealthHeader: DashboardWidgetConfig = {
  id: "section-header-google-ads-health",
  title: "Google Ads health",
  description: "Mock tables highlighting the campaigns, terms, and pages worth a closer look — real rows arrive once Google Ads is connected.",
  type: "section_header",
  section: "google-ads-health",
  order: 0,
  visible: true,
  size: "full",
};

const googleAdsHealthWidgets: DashboardWidgetConfig[] = [
  {
    id: "ads-health-high-spend-low-conversion",
    title: "Campaigns with high spend and low conversion",
    description: "Campaigns spending significantly more than they're converting.",
    type: "table",
    source: "Google Ads",
    section: "google-ads-health",
    order: 1,
    visible: true,
    size: "lg",
    mockDataKey: "highSpendLowConversion",
  },
  {
    id: "ads-health-search-terms-no-conversion",
    title: "Search terms with spend but no conversion",
    description: "Search terms that have spent budget without producing a single conversion.",
    type: "table",
    source: "Google Ads",
    section: "google-ads-health",
    order: 2,
    visible: true,
    size: "lg",
    mockDataKey: "searchTermsNoConversion",
  },
  {
    id: "ads-health-declining-ctr-keywords",
    title: "Keywords with declining CTR",
    description: "Keywords whose click-through rate has dropped meaningfully over recent weeks.",
    type: "table",
    source: "Google Ads",
    section: "google-ads-health",
    order: 3,
    visible: true,
    size: "lg",
    mockDataKey: "decliningCtrKeywords",
  },
  {
    id: "ads-health-poor-conversion-rate-ad-groups",
    title: "Ad groups with poor conversion rate",
    description: "Ad groups converting well below the account average despite healthy traffic.",
    type: "table",
    source: "Google Ads",
    section: "google-ads-health",
    order: 4,
    visible: true,
    size: "lg",
    mockDataKey: "poorConversionRateAdGroups",
  },
  {
    id: "ads-health-budget-limited-campaigns",
    title: "Budget limited campaigns",
    description: "Campaigns losing impression share because their daily budget is capped.",
    type: "table",
    source: "Google Ads",
    section: "google-ads-health",
    order: 5,
    visible: true,
    size: "lg",
    mockDataKey: "budgetLimitedCampaigns",
  },
  {
    id: "ads-health-weak-landing-pages",
    title: "Landing pages with weak performance",
    description: "Landing pages receiving traffic but converting or retaining visitors poorly.",
    type: "table",
    source: "Google Ads",
    section: "google-ads-health",
    order: 6,
    visible: true,
    size: "lg",
    mockDataKey: "weakLandingPages",
  },
  {
    id: "ads-top-campaigns",
    title: "Top campaigns",
    description: "Campaigns driving the most clicks, impressions, and conversions for this account.",
    type: "table",
    source: "Google Ads",
    section: "google-ads-health",
    order: 7,
    visible: true,
    size: "lg",
    mockDataKey: "topCampaigns",
  },
  {
    id: "ads-campaigns-performance-drop",
    title: "Campaigns with performance drop",
    description: "Campaigns whose conversions, CTR, or clicks have declined meaningfully over recent weeks.",
    type: "table",
    source: "Google Ads",
    section: "google-ads-health",
    order: 8,
    visible: true,
    size: "lg",
    mockDataKey: "campaignsWithPerformanceDrop",
  },
];

const ga4PerformanceHeader: DashboardWidgetConfig = {
  id: "section-header-ga4-performance",
  title: "GA4 performance",
  description: "Mock tables tracking how visitors engage once they land — real rows arrive once GA4 is connected.",
  type: "section_header",
  section: "ga4-performance",
  order: 0,
  visible: true,
  size: "full",
};

const ga4PerformanceWidgets: DashboardWidgetConfig[] = [
  {
    id: "ga4-top-engagement-landing-pages",
    title: "Landing pages with the strongest engagement",
    description: "Pages holding visitors' attention longest and converting it into key events — patterns worth repeating elsewhere.",
    type: "table",
    source: "GA4",
    section: "ga4-performance",
    order: 1,
    visible: true,
    size: "lg",
    mockDataKey: "topEngagementLandingPages",
  },
  {
    id: "ga4-declining-engaged-sessions-pages",
    title: "Landing pages losing engaged sessions",
    description: "Pages where engaged-session volume has dropped meaningfully over recent weeks.",
    type: "table",
    source: "GA4",
    section: "ga4-performance",
    order: 2,
    visible: true,
    size: "lg",
    mockDataKey: "decliningEngagedSessionsPages",
  },
  {
    id: "ga4-channels-driving-key-events",
    title: "Channels driving the most key events",
    description: "Which acquisition channels are converting sessions into sign-ups, trials, and purchases — and how efficiently.",
    type: "table",
    source: "GA4",
    section: "ga4-performance",
    order: 3,
    visible: true,
    size: "lg",
    mockDataKey: "channelsDrivingKeyEvents",
  },
  {
    id: "ga4-rising-bounce-landing-pages",
    title: "Landing pages with rising bounce rate",
    description: "Pages where visitors are leaving without engaging — often the first sign of a mismatch with what brought them there.",
    type: "table",
    source: "GA4",
    section: "ga4-performance",
    order: 4,
    visible: true,
    size: "lg",
    mockDataKey: "risingBounceLandingPages",
  },
];

const searchConsoleHeader: DashboardWidgetConfig = {
  id: "section-header-search-console-opportunities",
  title: "Search Console opportunities",
  description: "Mock tables surfacing organic queries and pages with room to grow — real rows arrive once Search Console is connected.",
  type: "section_header",
  section: "search-console-opportunities",
  order: 0,
  visible: true,
  size: "full",
};

const searchConsoleWidgets: DashboardWidgetConfig[] = [
  {
    id: "sc-opportunities-high-impressions-low-ctr",
    title: "Queries with high impressions but low CTR",
    description: "Queries seen often in search results but rarely clicked — usually a title or snippet problem.",
    type: "table",
    source: "Search Console",
    section: "search-console-opportunities",
    order: 1,
    visible: true,
    size: "lg",
    mockDataKey: "highImpressionsLowCtr",
  },
  {
    id: "sc-opportunities-position-4-to-20",
    title: "Queries ranking position 4 to 20",
    description: "Queries close to page one — small ranking gains here can produce outsized click gains.",
    type: "table",
    source: "Search Console",
    section: "search-console-opportunities",
    order: 2,
    visible: true,
    size: "lg",
    mockDataKey: "position4to20",
  },
  {
    id: "sc-opportunities-rising-impressions",
    title: "Queries with rising impressions",
    description: "Queries gaining visibility quickly — early signals of growing search demand.",
    type: "table",
    source: "Search Console",
    section: "search-console-opportunities",
    order: 3,
    visible: true,
    size: "lg",
    mockDataKey: "risingImpressions",
  },
  {
    id: "sc-opportunities-pages-losing-clicks",
    title: "Pages losing clicks",
    description: "Pages that have lost a meaningful share of organic clicks recently.",
    type: "table",
    source: "Search Console",
    section: "search-console-opportunities",
    order: 4,
    visible: true,
    size: "lg",
    mockDataKey: "pagesLosingClicks",
  },
  {
    id: "sc-opportunities-pages-gaining-impressions-not-clicks",
    title: "Pages gaining impressions but not clicks",
    description: "Pages becoming more visible in search without a matching increase in clicks.",
    type: "table",
    source: "Search Console",
    section: "search-console-opportunities",
    order: 5,
    visible: true,
    size: "lg",
    mockDataKey: "pagesGainingImpressionsNotClicks",
  },
  {
    id: "sc-top-queries",
    title: "Top queries",
    description: "The organic search queries driving the most clicks for this property.",
    type: "table",
    source: "Search Console",
    section: "search-console-opportunities",
    order: 6,
    visible: true,
    size: "lg",
    mockDataKey: "topQueries",
  },
  {
    id: "sc-top-pages",
    title: "Top pages",
    description: "The pages earning the most organic clicks and impressions for this property.",
    type: "table",
    source: "Search Console",
    section: "search-console-opportunities",
    order: 7,
    visible: true,
    size: "lg",
    mockDataKey: "topPages",
  },
  {
    id: "sc-declining-pages",
    title: "Declining pages",
    description: "Pages whose organic clicks, impressions, or ranking have dropped meaningfully over recent weeks.",
    type: "table",
    source: "Search Console",
    section: "search-console-opportunities",
    order: 8,
    visible: true,
    size: "lg",
    mockDataKey: "decliningPages",
  },
];

const paidVsOrganicHeader: DashboardWidgetConfig = {
  id: "section-header-paid-vs-organic",
  title: "Paid vs Organic comparison",
  description: "A preview of the full query comparison tool — matching Google Ads search terms against Search Console queries to spot overlap and gaps.",
  type: "section_header",
  section: "paid-vs-organic",
  order: 0,
  visible: true,
  size: "full",
};

const paidVsOrganicWidgets: DashboardWidgetConfig[] = [
  {
    id: "paid-vs-organic-preview",
    title: "Search terms vs. organic queries",
    description: "One sample row per opportunity category — the full comparison page will let you filter, sort, and act on every match.",
    type: "comparison_table",
    section: "paid-vs-organic",
    order: 1,
    visible: true,
    size: "full",
    mockDataKey: "queryComparisonPreview",
  },
];

/**
 * The full dashboard registry, in section order. `DashboardShell` groups
 * these by `section`, and each `DashboardSection` sorts its slice by `order`
 * and skips entries with `visible: false` — exactly how a database-backed
 * per-user layout would behave once `Dashboard` / `DashboardWidget` rows
 * replace this array.
 */
export const dashboardWidgetRegistry: DashboardWidgetConfig[] = [
  firstGlanceHeader,
  ...firstGlanceMetricWidgets,
  aiInsightsHeader,
  ...aiInsightWidgets,
  googleAdsHealthHeader,
  ...googleAdsHealthWidgets,
  ga4PerformanceHeader,
  ...ga4PerformanceWidgets,
  searchConsoleHeader,
  ...searchConsoleWidgets,
  paidVsOrganicHeader,
  ...paidVsOrganicWidgets,
];
