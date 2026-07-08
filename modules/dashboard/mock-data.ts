/**
 * MOCK DATA — Second Mind MVP dashboard (mock-dashboard stage).
 *
 * Every value below is fabricated for layout, UX, and widget-architecture
 * validation only — no Google Ads / GA4 / Search Console / AI calls happen
 * here. Shapes mirror what those real integrations and the rules/insights
 * engine will eventually return, so a later stage can swap this file for a
 * real data-loading layer without changing how widgets render.
 *
 * Each export is keyed by the `mockDataKey` strings used in `widget-config.ts`.
 */

import type { WidgetSource } from "./types";

// ---------------------------------------------------------------------------
// First-glance metric cards
// ---------------------------------------------------------------------------

/** Semantic state of a metric's change — independent of its raw direction.
 *  e.g. "Cost per conversion" falling is a `positive` trend even though the
 *  signed change ("-9.1%") points down. `TrendIndicator` renders the arrow
 *  from the sign and the color/label from this field, so the two never
 *  silently disagree. */
export type TrendState = "positive" | "negative" | "neutral";

export interface MetricCardData {
  id: string;
  title: string;
  value: string;
  /** Signed, formatted change vs. the previous period, e.g. "+6.2%" or "-0.3 pts". */
  change: string;
  trend: TrendState;
  helperLabel: string;
  source: WidgetSource;
}

export const mockMetricCards: Record<string, MetricCardData> = {
  spend: {
    id: "spend",
    title: "Spend",
    value: "$8,420",
    change: "+6.2%",
    trend: "neutral",
    helperLabel: "vs. previous 30 days",
    source: "Google Ads",
  },
  conversions: {
    id: "conversions",
    title: "Conversions",
    value: "312",
    change: "+18.4%",
    trend: "positive",
    helperLabel: "vs. previous 30 days",
    source: "Google Ads",
  },
  costPerConversion: {
    id: "cost-per-conversion",
    title: "Cost per conversion",
    value: "$26.99",
    change: "-9.1%",
    trend: "positive",
    helperLabel: "Lower is better",
    source: "Google Ads",
  },
  conversionRate: {
    id: "conversion-rate",
    title: "Conversion rate",
    value: "4.8%",
    change: "+0.6 pts",
    trend: "positive",
    helperLabel: "vs. previous 30 days",
    source: "Google Ads",
  },
  clicks: {
    id: "clicks",
    title: "Clicks",
    value: "9,840",
    change: "+3.1%",
    trend: "neutral",
    helperLabel: "vs. previous 30 days",
    source: "Google Ads",
  },
  impressions: {
    id: "impressions",
    title: "Impressions",
    value: "482,300",
    change: "-2.4%",
    trend: "neutral",
    helperLabel: "vs. previous 30 days",
    source: "Google Ads",
  },
  ctr: {
    id: "ctr",
    title: "CTR",
    value: "2.04%",
    change: "-0.3 pts",
    trend: "negative",
    helperLabel: "Click-through rate",
    source: "Google Ads",
  },
  organicClicks: {
    id: "organic-clicks",
    title: "Organic clicks",
    value: "6,210",
    change: "+11.7%",
    trend: "positive",
    helperLabel: "vs. previous 30 days",
    source: "Search Console",
  },
  organicImpressions: {
    id: "organic-impressions",
    title: "Organic impressions",
    value: "188,400",
    change: "+4.5%",
    trend: "positive",
    helperLabel: "vs. previous 30 days",
    source: "Search Console",
  },
  organicCtr: {
    id: "organic-ctr",
    title: "Organic CTR",
    value: "3.3%",
    change: "-0.2 pts",
    trend: "negative",
    helperLabel: "Click-through rate",
    source: "Search Console",
  },
  ga4Users: {
    id: "ga4-users",
    title: "GA4 users",
    value: "14,920",
    change: "+7.8%",
    trend: "positive",
    helperLabel: "vs. previous 30 days",
    source: "GA4",
  },
  activeUsers: {
    id: "active-users",
    title: "Active users",
    value: "14,920",
    change: "+7.8%",
    trend: "positive",
    helperLabel: "vs. previous 30 days",
    source: "GA4",
  },
  newUsers: {
    id: "new-users",
    title: "New users",
    value: "11,340",
    change: "+9.2%",
    trend: "positive",
    helperLabel: "vs. previous 30 days",
    source: "GA4",
  },
  engagementRate: {
    id: "engagement-rate",
    title: "Engagement rate",
    value: "56.20%",
    change: "+1.4 pts",
    trend: "positive",
    helperLabel: "vs. previous 30 days",
    source: "GA4",
  },
  sessions: {
    id: "sessions",
    title: "Sessions",
    value: "21,540",
    change: "+5.2%",
    trend: "positive",
    helperLabel: "vs. previous 30 days",
    source: "GA4",
  },
  engagedSessions: {
    id: "engaged-sessions",
    title: "Engaged sessions",
    value: "13,760",
    change: "-1.6%",
    trend: "negative",
    helperLabel: "vs. previous 30 days",
    source: "GA4",
  },
  keyEvents: {
    id: "key-events",
    title: "Key events",
    value: "845",
    change: "+22.3%",
    trend: "positive",
    helperLabel: "Sign-ups, trials, purchases",
    source: "GA4",
  },
};

// ---------------------------------------------------------------------------
// AI insight prompt cards
//
// These are fixed entry-point cards previewing the questions the AI layer
// will eventually answer from the rules engine's output — not generated
// `Insight` rows (see `modules/insights/types.ts` for that real shape).
// ---------------------------------------------------------------------------

export type InsightPrioritySeverity = "info" | "warning" | "critical";

export interface InsightPromptCardData {
  id: string;
  title: string;
  explanation: string;
  severity: InsightPrioritySeverity;
  recommendedAction: string;
  relatedPlatform: string;
  relatedMetric: string;
  /** Short display label for the period, e.g. "Yesterday", "Last 7 days". */
  period?: string;
  /** Number of days in the insight period (1, 7, 30, 90). */
  periodDays?: number;
}

export const mockInsightCards: Record<string, InsightPromptCardData> = {
  whatChanged: {
    id: "what-changed",
    title: "What changed?",
    explanation:
      "Surfaces the most significant week-over-week shifts across spend, conversions, and traffic so you know where to look first.",
    severity: "info",
    recommendedAction: "Review the conversion dip in Search campaigns from the last 7 days.",
    relatedPlatform: "Google Ads",
    relatedMetric: "Conversions",
  },
  whatNeedsAttention: {
    id: "what-needs-attention",
    title: "What needs attention?",
    explanation:
      "Flags the campaigns, queries, and pages that are actively working against your goals right now.",
    severity: "critical",
    recommendedAction: "Investigate why \"checkout software\" spent $340 with zero conversions this month.",
    relatedPlatform: "Google Ads",
    relatedMetric: "Cost per conversion",
  },
  whatImproved: {
    id: "what-improved",
    title: "What improved?",
    explanation: "Highlights the wins worth understanding and repeating, so good changes don't go unnoticed.",
    severity: "info",
    recommendedAction: "Engaged sessions from organic search rose 14% — review what content drove it.",
    relatedPlatform: "GA4",
    relatedMetric: "Engaged sessions",
  },
  whatShouldITest: {
    id: "what-should-i-test",
    title: "What should I test?",
    explanation:
      "Suggests concrete experiments — new ad copy, bids, or landing pages — based on patterns the rules engine noticed.",
    severity: "warning",
    recommendedAction: "Test a new headline for the \"email migration\" ad group — CTR has slipped three weeks running.",
    relatedPlatform: "Google Ads",
    relatedMetric: "CTR",
  },
  wastedBudgetKeywords: {
    id: "wasted-budget-keywords",
    title: "What keywords are wasting budget?",
    explanation: "Lists keywords and search terms that consistently spend without producing conversions.",
    severity: "critical",
    recommendedAction: "Pause or restructure the 3 search terms that spent over $50 with no conversions in 30 days.",
    relatedPlatform: "Google Ads",
    relatedMetric: "Spend",
  },
  organicQueriesForAds: {
    id: "organic-queries-for-ads",
    title: "What organic queries can support Google Ads?",
    explanation: "Finds queries already ranking organically that could justify new or expanded paid campaigns.",
    severity: "warning",
    recommendedAction: "Consider a campaign around \"email client for teams\" — ranking #6 organically with rising impressions.",
    relatedPlatform: "Search Console",
    relatedMetric: "Organic impressions",
  },
  paidTermsForSeo: {
    id: "paid-terms-for-seo",
    title: "What paid terms should become SEO topics?",
    explanation: "Identifies search terms you're paying for that could earn free organic traffic with the right content.",
    severity: "warning",
    recommendedAction: "Brief a landing page for \"secure email for small business\" — high paid cost, no organic presence yet.",
    relatedPlatform: "Cross-platform",
    relatedMetric: "Cost per conversion & Organic clicks",
  },

  // ---------------------------------------------------------------------------
  // Search Console query-level performance insight cards
  // Slots for live data from syncQueryDailyTotals / search_console_query_day.
  // ---------------------------------------------------------------------------

  scQueryClickIncrease30d: {
    id: "sc-query-click-increase-30d",
    title: "\"best email software\" gained +142 organic clicks",
    explanation: "Last 30 days vs previous 30 days: this query grew from 58 to 200 clicks. It is gaining traction and may be worth expanding with supporting content.",
    severity: "info",
    recommendedAction: "Create supporting content or strengthen internal links to the ranking page for this query.",
    relatedPlatform: "Search Console",
    relatedMetric: "Organic clicks",
    period: "Last 30 days",
    periodDays: 30,
  },
  scQueryClickDecrease30d: {
    id: "sc-query-click-decrease-30d",
    title: "\"project management tool\" lost −89 organic clicks",
    explanation: "Last 30 days vs previous 30 days: clicks for this query fell from 210 to 121. A ranking drop or competitor improvement may be the cause.",
    severity: "warning",
    recommendedAction: "Check the ranking page for freshness, update title and meta description, and review competitor content.",
    relatedPlatform: "Search Console",
    relatedMetric: "Organic clicks",
    period: "Last 30 days",
    periodDays: 30,
  },
  scQueryImpressionIncrease7d: {
    id: "sc-query-impression-increase-7d",
    title: "\"email migration service\" impressions up +1,840 this week",
    explanation: "Last 7 days vs previous 7 days: impressions for this query rose from 640 to 2,480. Growing search demand — clicks have not yet followed.",
    severity: "info",
    recommendedAction: "Improve the title tag and meta description for the ranking page to convert rising impressions into clicks.",
    relatedPlatform: "Search Console",
    relatedMetric: "Organic impressions",
    period: "Last 7 days",
    periodDays: 7,
  },
  scQueryImpressionDecrease7d: {
    id: "sc-query-impression-decrease-7d",
    title: "\"team inbox software\" impressions dropped −920 this week",
    explanation: "Last 7 days vs previous 7 days: impressions fell from 1,840 to 920. Reduced visibility in search results may signal a ranking loss.",
    severity: "warning",
    recommendedAction: "Check for indexing issues or ranking drops in Search Console. Verify the page is crawlable and has not lost backlinks.",
    relatedPlatform: "Search Console",
    relatedMetric: "Organic impressions",
    period: "Last 7 days",
    periodDays: 7,
  },
  scQueryImpressionIncrease30d: {
    id: "sc-query-impression-increase-30d",
    title: "\"secure email client\" impressions up +6,200 in 30 days",
    explanation: "Last 30 days vs previous 30 days: impressions grew from 3,100 to 9,300. Search demand is expanding — the page is appearing more often in results.",
    severity: "info",
    recommendedAction: "Strengthen the page with additional supporting content and internal links to maintain and build on this visibility gain.",
    relatedPlatform: "Search Console",
    relatedMetric: "Organic impressions",
    period: "Last 30 days",
    periodDays: 30,
  },
  scQueryImpressionDecrease30d: {
    id: "sc-query-impression-decrease-30d",
    title: "\"email for remote teams\" impressions down −4,100 in 30 days",
    explanation: "Last 30 days vs previous 30 days: impressions fell from 7,400 to 3,300. The page is appearing less often in search results, likely due to a ranking decline.",
    severity: "warning",
    recommendedAction: "Audit the page for thin content or technical issues. Review which competitors have moved above it in search results.",
    relatedPlatform: "Search Console",
    relatedMetric: "Organic impressions",
    period: "Last 30 days",
    periodDays: 30,
  },
  scQueryPositionImprovement30d: {
    id: "sc-query-position-improvement-30d",
    title: "\"email archiving tool\" improved from position 9.4 → 3.1",
    explanation: "Last 30 days vs previous 30 days: average position for this query improved by 6.3 places. The page is ranking much closer to the top of search results.",
    severity: "info",
    recommendedAction: "Capitalise on this ranking gain by improving the title tag and meta description to increase CTR from the higher position.",
    relatedPlatform: "Search Console",
    relatedMetric: "Average position",
    period: "Last 30 days",
    periodDays: 30,
  },
  scQueryPositionDecline30d: {
    id: "sc-query-position-decline-30d",
    title: "\"business email hosting\" fell from position 4.2 → 11.7",
    explanation: "Last 30 days vs previous 30 days: average position dropped by 7.5 places, pushing the page off the first page of results. Clicks and impressions are likely to follow.",
    severity: "warning",
    recommendedAction: "Review the page for content freshness, E-E-A-T signals, and lost backlinks. Check whether competitors have published stronger pages for this query.",
    relatedPlatform: "Search Console",
    relatedMetric: "Average position",
    period: "Last 30 days",
    periodDays: 30,
  },
};

// ---------------------------------------------------------------------------
// Generic data table shape — shared by Google Ads health and Search Console
// opportunity widgets so each table is just column + row config.
// ---------------------------------------------------------------------------

export interface DataTableColumn {
  key: string;
  label: string;
  align?: "left" | "right";
}

export type DataTableRow = Record<string, string | number>;

export interface DataTableData {
  columns: DataTableColumn[];
  rows: DataTableRow[];
  /** Shown via `EmptyState` when `rows` is empty. */
  emptyMessage: string;
}

// ---------------------------------------------------------------------------
// Google Ads health tables
// ---------------------------------------------------------------------------

const adsActionColumn: DataTableColumn = { key: "suggestedAction", label: "Suggested action" };

export const mockGoogleAdsHealthTables: Record<string, DataTableData> = {
  highSpendLowConversion: {
    columns: [
      { key: "campaign", label: "Campaign" },
      { key: "spend", label: "Spend", align: "right" },
      { key: "conversions", label: "Conversions", align: "right" },
      { key: "costPerConversion", label: "Cost / conversion", align: "right" },
      adsActionColumn,
    ],
    rows: [
      { campaign: "Brand — Search", spend: "$2,180", conversions: 6, costPerConversion: "$363.33", suggestedAction: "Review search term match types — spend is concentrated on broad terms." },
      { campaign: "Competitor Conquesting", spend: "$1,640", conversions: 2, costPerConversion: "$820.00", suggestedAction: "Pause underperforming ad groups and reallocate budget to Brand." },
      { campaign: "Generic — Display Remarketing", spend: "$960", conversions: 1, costPerConversion: "$960.00", suggestedAction: "Test narrower audience segments before increasing spend." },
    ],
    emptyMessage: "No campaigns are currently combining high spend with low conversions.",
  },
  searchTermsNoConversion: {
    columns: [
      { key: "searchTerm", label: "Search term" },
      { key: "matchType", label: "Match type" },
      { key: "spend", label: "Spend", align: "right" },
      { key: "clicks", label: "Clicks", align: "right" },
      adsActionColumn,
    ],
    rows: [
      { searchTerm: "free email migration tool", matchType: "Broad match", spend: "$284", clicks: 61, suggestedAction: "Add as a negative keyword or move to a dedicated low-bid campaign." },
      { searchTerm: "best email client 2025", matchType: "Phrase match", spend: "$199", clicks: 44, suggestedAction: "Review landing page relevance — high clicks, no signups." },
      { searchTerm: "email app for teams", matchType: "Broad match", spend: "$176", clicks: 38, suggestedAction: "Test a tighter match type to reduce wasted impressions." },
    ],
    emptyMessage: "No search terms spent budget without producing at least one conversion.",
  },
  decliningCtrKeywords: {
    columns: [
      { key: "keyword", label: "Keyword" },
      { key: "campaign", label: "Campaign" },
      { key: "ctr", label: "CTR", align: "right" },
      { key: "change", label: "Change", align: "right" },
      adsActionColumn,
    ],
    rows: [
      { keyword: "secure email app", campaign: "Brand — Search", ctr: "1.8%", change: "-0.6 pts", suggestedAction: "Refresh ad copy — current variants have run for 60+ days." },
      { keyword: "email client for business", campaign: "Generic — Search", ctr: "1.2%", change: "-0.4 pts", suggestedAction: "Test new headlines highlighting security and team features." },
      { keyword: "encrypted email service", campaign: "Competitor Conquesting", ctr: "0.9%", change: "-0.3 pts", suggestedAction: "Review ad relevance against the landing page headline." },
    ],
    emptyMessage: "No keywords have shown a meaningful CTR decline recently.",
  },
  poorConversionRateAdGroups: {
    columns: [
      { key: "adGroup", label: "Ad group" },
      { key: "campaign", label: "Campaign" },
      { key: "conversionRate", label: "Conversion rate", align: "right" },
      { key: "clicks", label: "Clicks", align: "right" },
      adsActionColumn,
    ],
    rows: [
      { adGroup: "Migration — Free Trial", campaign: "Brand — Search", conversionRate: "1.1%", clicks: 212, suggestedAction: "Audit the trial sign-up flow for friction or broken tracking." },
      { adGroup: "Teams — Onboarding", campaign: "Generic — Search", conversionRate: "0.8%", clicks: 168, suggestedAction: "Align the ad's promise with the landing page's actual offer." },
    ],
    emptyMessage: "No ad groups are currently converting below a healthy rate.",
  },
  budgetLimitedCampaigns: {
    columns: [
      { key: "campaign", label: "Campaign" },
      { key: "dailyBudget", label: "Daily budget", align: "right" },
      { key: "lostImpressionShare", label: "Lost impr. share (budget)", align: "right" },
      adsActionColumn,
    ],
    rows: [],
    emptyMessage: "No campaigns are currently losing impression share to budget limits — nothing to review here.",
  },
  weakLandingPages: {
    columns: [
      { key: "landingPage", label: "Landing page" },
      { key: "sessions", label: "Sessions", align: "right" },
      { key: "conversionRate", label: "Conversion rate", align: "right" },
      { key: "bounceRate", label: "Bounce rate", align: "right" },
      adsActionColumn,
    ],
    rows: [
      { landingPage: "/migrate-from-gmail", sessions: "1,840", conversionRate: "1.4%", bounceRate: "68%", suggestedAction: "Simplify the above-the-fold message — high traffic, low follow-through." },
      { landingPage: "/pricing", sessions: "1,210", conversionRate: "2.1%", bounceRate: "59%", suggestedAction: "Test clearer plan comparisons and a single primary call to action." },
      { landingPage: "/security", sessions: "640", conversionRate: "0.9%", bounceRate: "71%", suggestedAction: "Add social proof and condense technical copy for faster scanning." },
    ],
    emptyMessage: "No landing pages are currently underperforming relative to their traffic.",
  },
  topCampaigns: {
    columns: [
      { key: "campaign", label: "Campaign" },
      { key: "spend", label: "Spend", align: "right" },
      { key: "clicks", label: "Clicks", align: "right" },
      { key: "impressions", label: "Impressions", align: "right" },
      { key: "ctr", label: "CTR", align: "right" },
      { key: "conversions", label: "Conversions", align: "right" },
      { key: "costPerConversion", label: "Cost / conversion", align: "right" },
      adsActionColumn,
    ],
    rows: [
      { campaign: "Brand — Search", spend: "$3,420", clicks: "1,840", impressions: "42,600", ctr: "4.3%", conversions: 48, costPerConversion: "$71.25", suggestedAction: "Strong performer — protect budget and monitor for competitor bid increases." },
      { campaign: "Generic — Search", spend: "$2,910", clicks: "1,260", impressions: "38,400", ctr: "3.3%", conversions: 29, costPerConversion: "$100.34", suggestedAction: "CPA is climbing — review broad match terms driving the spend increase." },
      { campaign: "Retargeting — All Visitors", spend: "$1,180", clicks: "940", impressions: "24,100", ctr: "3.9%", conversions: 22, costPerConversion: "$53.64", suggestedAction: "Efficient retargeting — consider raising the frequency cap to capture more volume." },
    ],
    emptyMessage: "No campaign data is available for this account yet.",
  },
  campaignsWithPerformanceDrop: {
    columns: [
      { key: "campaign", label: "Campaign" },
      { key: "spend", label: "Spend", align: "right" },
      { key: "clicks", label: "Clicks", align: "right" },
      { key: "conversions", label: "Conversions", align: "right" },
      { key: "ctr", label: "CTR", align: "right" },
      { key: "change", label: "Change", align: "right" },
      adsActionColumn,
    ],
    rows: [
      { campaign: "Competitor Conquesting", spend: "$1,640", clicks: 284, conversions: 2, ctr: "1.1%", change: "Conversions -67%", suggestedAction: "Competitors may have updated landing pages — review ad relevance and bid strategy." },
      { campaign: "Generic — Display Remarketing", spend: "$960", clicks: 198, conversions: 1, ctr: "0.8%", change: "CTR -1.4 pts", suggestedAction: "Refresh creatives — display fatigue is likely after 45+ days with the same set." },
      { campaign: "YouTube — Awareness", spend: "$740", clicks: 112, conversions: 0, ctr: "0.5%", change: "Clicks -38%", suggestedAction: "Pause and review targeting — broad audience may no longer match current intent signals." },
    ],
    emptyMessage: "No campaigns are currently showing a meaningful performance drop — nothing to review here.",
  },
};

// ---------------------------------------------------------------------------
// Search Console opportunity tables
// ---------------------------------------------------------------------------

const scActionColumn: DataTableColumn = { key: "suggestedAction", label: "Suggested action" };
const scSharedColumns = (queryOrPageLabel: string): DataTableColumn[] => [
  { key: "queryOrPage", label: queryOrPageLabel },
  { key: "clicks", label: "Clicks", align: "right" },
  { key: "impressions", label: "Impressions", align: "right" },
  { key: "ctr", label: "CTR", align: "right" },
  { key: "averagePosition", label: "Avg. position", align: "right" },
  { key: "change", label: "Change", align: "right" },
  scActionColumn,
];

export const mockSearchConsoleTables: Record<string, DataTableData> = {
  highImpressionsLowCtr: {
    columns: scSharedColumns("Query"),
    rows: [
      { queryOrPage: "encrypted email for small business", clicks: 42, impressions: "18,400", ctr: "0.2%", averagePosition: "6.4", change: "Impressions +12%", suggestedAction: "Rewrite the title tag and meta description to better match search intent." },
      { queryOrPage: "email migration checklist", clicks: 38, impressions: "14,200", ctr: "0.3%", averagePosition: "7.1", change: "Impressions +8%", suggestedAction: "Add a featured-snippet-friendly summary near the top of the page." },
      { queryOrPage: "best business email provider", clicks: 29, impressions: "11,650", ctr: "0.2%", averagePosition: "8.9", change: "Impressions +5%", suggestedAction: "Test a more specific, benefit-led title for this query cluster." },
    ],
    emptyMessage: "No queries are currently combining high impressions with low click-through.",
  },
  position4to20: {
    columns: scSharedColumns("Query"),
    rows: [
      { queryOrPage: "secure email hosting", clicks: 64, impressions: "5,210", ctr: "1.2%", averagePosition: "6.8", change: "Position +1.4", suggestedAction: "Strengthen internal links to this page from related guides." },
      { queryOrPage: "email client comparison", clicks: 51, impressions: "4,380", ctr: "1.2%", averagePosition: "9.3", change: "Position +0.6", suggestedAction: "Expand the comparison table — competitors rank with more detail." },
      { queryOrPage: "switch from gmail to custom domain", clicks: 33, impressions: "2,940", ctr: "1.1%", averagePosition: "12.5", change: "Position +2.1", suggestedAction: "Add a step-by-step migration guide section to capture this intent." },
    ],
    emptyMessage: "No queries are currently ranking in the position 4–20 range.",
  },
  risingImpressions: {
    columns: scSharedColumns("Query"),
    rows: [
      { queryOrPage: "ai email assistant", clicks: 18, impressions: "6,840", ctr: "0.3%", averagePosition: "14.2", change: "Impressions +64%", suggestedAction: "Publish a dedicated page — this query cluster is growing quickly." },
      { queryOrPage: "email app with calendar", clicks: 26, impressions: "5,120", ctr: "0.5%", averagePosition: "11.8", change: "Impressions +41%", suggestedAction: "Add calendar-feature content to the relevant landing page." },
      { queryOrPage: "private email for freelancers", clicks: 21, impressions: "3,760", ctr: "0.6%", averagePosition: "10.4", change: "Impressions +29%", suggestedAction: "Create a freelancer-focused use case page to match growing demand." },
    ],
    emptyMessage: "No queries have shown a significant rise in impressions recently.",
  },
  pagesLosingClicks: {
    columns: scSharedColumns("Page"),
    rows: [
      { queryOrPage: "/features/security", clicks: 86, impressions: "9,420", ctr: "0.9%", averagePosition: "5.2", change: "Clicks -22%", suggestedAction: "Check for recent on-page changes — this page lost ranking ground." },
      { queryOrPage: "/blog/email-encryption-guide", clicks: 64, impressions: "7,180", ctr: "0.9%", averagePosition: "6.7", change: "Clicks -17%", suggestedAction: "Refresh outdated sections and update the publish date." },
      { queryOrPage: "/compare/gmail-alternatives", clicks: 41, impressions: "5,960", ctr: "0.7%", averagePosition: "8.1", change: "Clicks -13%", suggestedAction: "Review competitor pages that recently outranked this comparison." },
    ],
    emptyMessage: "No pages have lost a meaningful share of clicks recently.",
  },
  pagesGainingImpressionsNotClicks: {
    columns: scSharedColumns("Page"),
    rows: [],
    emptyMessage: "No pages are currently gaining visibility without gaining clicks — nothing to review here.",
  },
  topQueries: {
    columns: scSharedColumns("Query"),
    rows: [
      { queryOrPage: "secure email for business", clicks: 312, impressions: "24,800", ctr: "1.3%", averagePosition: "3.1", change: "Clicks +9%", suggestedAction: "Keep this page fresh — it's the single largest source of organic clicks." },
      { queryOrPage: "email migration guide", clicks: 248, impressions: "19,650", ctr: "1.3%", averagePosition: "3.6", change: "Clicks +4%", suggestedAction: "Add related internal links to spread this query's authority to nearby pages." },
      { queryOrPage: "best email app 2025", clicks: 201, impressions: "21,300", ctr: "0.9%", averagePosition: "4.4", change: "Clicks steady", suggestedAction: "Monitor for seasonal shifts — this query trends with year-based searches." },
    ],
    emptyMessage: "No query data is available for this property yet.",
  },
  topPages: {
    columns: scSharedColumns("Page"),
    rows: [
      { queryOrPage: "/", clicks: 486, impressions: "38,200", ctr: "1.3%", averagePosition: "2.8", change: "Clicks +6%", suggestedAction: "Keep the homepage's messaging aligned with the queries driving this traffic." },
      { queryOrPage: "/features/security", clicks: 322, impressions: "27,900", ctr: "1.2%", averagePosition: "3.4", change: "Clicks +3%", suggestedAction: "Use this page's strong ranking to link out to related comparison pages." },
      { queryOrPage: "/blog/email-migration-guide", clicks: 274, impressions: "22,100", ctr: "1.2%", averagePosition: "4.0", change: "Clicks steady", suggestedAction: "Refresh examples periodically to keep this guide's ranking durable." },
    ],
    emptyMessage: "No page data is available for this property yet.",
  },
  decliningPages: {
    columns: scSharedColumns("Page"),
    rows: [
      { queryOrPage: "/pricing", clicks: 58, impressions: "6,420", ctr: "0.9%", averagePosition: "9.6", change: "Clicks -19%, Position -2.1", suggestedAction: "Compare against the last refresh — ranking and clicks have dropped together." },
      { queryOrPage: "/integrations/google-workspace", clicks: 44, impressions: "5,180", ctr: "0.8%", averagePosition: "10.3", change: "Impressions -24%", suggestedAction: "Check whether a competitor page recently started outranking this one." },
      { queryOrPage: "/blog/why-switch-email-providers", clicks: 31, impressions: "4,760", ctr: "0.7%", averagePosition: "11.8", change: "Clicks -15%, Position -1.4", suggestedAction: "Update the publish date and refresh examples — this page is losing ground." },
    ],
    emptyMessage: "No pages have shown a meaningful decline in search performance recently.",
  },
};

// ---------------------------------------------------------------------------
// GA4 performance tables
// ---------------------------------------------------------------------------

const ga4ActionColumn: DataTableColumn = { key: "suggestedAction", label: "Suggested action" };

export const mockGa4Tables: Record<string, DataTableData> = {
  topEngagementLandingPages: {
    columns: [
      { key: "landingPage", label: "Landing page" },
      { key: "sessions", label: "Sessions", align: "right" },
      { key: "engagementRate", label: "Engagement rate", align: "right" },
      { key: "avgEngagementTime", label: "Avg. engagement time", align: "right" },
      { key: "keyEvents", label: "Key events", align: "right" },
      ga4ActionColumn,
    ],
    rows: [
      { landingPage: "/migrate-from-gmail", sessions: "4,120", engagementRate: "71%", avgEngagementTime: "2m 14s", keyEvents: 168, suggestedAction: "Mirror this page's structure on lower-performing migration guides." },
      { landingPage: "/features/security", sessions: "3,380", engagementRate: "68%", avgEngagementTime: "1m 58s", keyEvents: 142, suggestedAction: "Promote this page more heavily in paid and email — engagement is well above average." },
      { landingPage: "/blog/email-encryption-guide", sessions: "2,640", engagementRate: "64%", avgEngagementTime: "2m 32s", keyEvents: 96, suggestedAction: "Add a related-content module — readers stay long but rarely continue elsewhere." },
    ],
    emptyMessage: "No landing pages stood out for engagement in this period.",
  },
  decliningEngagedSessionsPages: {
    columns: [
      { key: "landingPage", label: "Landing page" },
      { key: "engagedSessions", label: "Engaged sessions", align: "right" },
      { key: "change", label: "Change", align: "right" },
      { key: "engagementRate", label: "Engagement rate", align: "right" },
      ga4ActionColumn,
    ],
    rows: [
      { landingPage: "/pricing", engagedSessions: "1,140", change: "-19%", engagementRate: "52%", suggestedAction: "Check for a recent layout or copy change — engagement dropped sharply this period." },
      { landingPage: "/compare/gmail-alternatives", engagedSessions: "860", change: "-14%", engagementRate: "49%", suggestedAction: "Refresh the comparison data — visitors may be bouncing to verify it's current." },
      { landingPage: "/onboarding", engagedSessions: "705", change: "-11%", engagementRate: "55%", suggestedAction: "Re-test the first-run flow on mobile — most of the drop is from mobile sessions." },
    ],
    emptyMessage: "No landing pages have shown a meaningful drop in engaged sessions recently.",
  },
  channelsDrivingKeyEvents: {
    columns: [
      { key: "channel", label: "Channel" },
      { key: "sessions", label: "Sessions", align: "right" },
      { key: "keyEvents", label: "Key events", align: "right" },
      { key: "conversionRate", label: "Session key event rate", align: "right" },
      ga4ActionColumn,
    ],
    rows: [
      { channel: "Organic Search", sessions: "8,420", keyEvents: 312, conversionRate: "3.7%", suggestedAction: "Double down on the content clusters feeding this channel — it converts best." },
      { channel: "Paid Search", sessions: "6,180", keyEvents: 248, conversionRate: "4.0%", suggestedAction: "Shift incremental budget here while conversion rate holds above account average." },
      { channel: "Direct", sessions: "3,960", keyEvents: 134, conversionRate: "3.4%", suggestedAction: "Tag more campaigns to move sessions out of \"Direct\" and into attributable channels." },
      { channel: "Referral", sessions: "1,540", keyEvents: 41, conversionRate: "2.7%", suggestedAction: "Audit referring domains — a few low-quality sources may be diluting this channel's rate." },
    ],
    emptyMessage: "No channels stood out for key-event volume in this period.",
  },
  risingBounceLandingPages: {
    columns: [
      { key: "landingPage", label: "Landing page" },
      { key: "sessions", label: "Sessions", align: "right" },
      { key: "bounceRate", label: "Bounce rate", align: "right" },
      { key: "change", label: "Change", align: "right" },
      ga4ActionColumn,
    ],
    rows: [],
    emptyMessage: "No landing pages are currently showing a meaningful rise in bounce rate — nothing to review here.",
  },
};

// ---------------------------------------------------------------------------
// Paid vs. Organic comparison preview
// ---------------------------------------------------------------------------

export type ComparisonPriority = "Low" | "Medium" | "High";

export interface QueryComparisonRow {
  id: string;
  searchTerm: string;
  organicQuery: string;
  matchType: string;
  cost: string;
  conversions: string;
  adsClicks: string;
  organicClicks: string;
  organicImpressions: string;
  organicCtr: string;
  averagePosition: string;
  opportunityType: string;
  priority: ComparisonPriority;
  recommendedAction: string;
}

/** One representative row per opportunity category — exact category labels per spec. */
export const mockQueryComparisonRows: QueryComparisonRow[] = [
  {
    id: "paid-only",
    searchTerm: "email migration service",
    organicQuery: "—",
    matchType: "Broad match",
    cost: "$420",
    conversions: "8",
    adsClicks: "52",
    organicClicks: "—",
    organicImpressions: "—",
    organicCtr: "—",
    averagePosition: "—",
    opportunityType: "Paid only",
    priority: "Low",
    recommendedAction: "Monitor — there's no organic presence yet to compare against.",
  },
  {
    id: "organic-only",
    searchTerm: "—",
    organicQuery: "how does email encryption work",
    matchType: "—",
    cost: "—",
    conversions: "—",
    adsClicks: "—",
    organicClicks: "94",
    organicImpressions: "8,200",
    organicCtr: "1.1%",
    averagePosition: "4.8",
    opportunityType: "Organic only",
    priority: "Low",
    recommendedAction: "No paid spend is competing here — keep nurturing this organic asset.",
  },
  {
    id: "both-paid-and-organic",
    searchTerm: "secure business email",
    organicQuery: "secure business email",
    matchType: "Phrase match",
    cost: "$310",
    conversions: "5",
    adsClicks: "41",
    organicClicks: "58",
    organicImpressions: "4,120",
    organicCtr: "1.4%",
    averagePosition: "6.1",
    opportunityType: "Both paid and organic",
    priority: "Medium",
    recommendedAction: "Compare landing pages — make sure paid and organic aren't competing for the same click.",
  },
  {
    id: "paid-converting-no-organic-query",
    searchTerm: "email client for remote teams",
    organicQuery: "—",
    matchType: "Exact match",
    cost: "$268",
    conversions: "9",
    adsClicks: "36",
    organicClicks: "—",
    organicImpressions: "—",
    organicCtr: "—",
    averagePosition: "—",
    opportunityType: "Paid converting but no organic query",
    priority: "High",
    recommendedAction: "Brief a landing page — this term converts well in paid with zero organic coverage.",
  },
  {
    id: "paid-expensive-weak-organic",
    searchTerm: "encrypted email hosting",
    organicQuery: "encrypted email hosting",
    matchType: "Broad match",
    cost: "$540",
    conversions: "3",
    adsClicks: "68",
    organicClicks: "6",
    organicImpressions: "640",
    organicCtr: "0.9%",
    averagePosition: "24.3",
    opportunityType: "Paid expensive but weak organic visibility",
    priority: "High",
    recommendedAction: "Invest in SEO for this term — high paid cost could shift toward organic over time.",
  },
  {
    id: "organic-high-impression-no-paid",
    searchTerm: "—",
    organicQuery: "best email app for small teams",
    matchType: "—",
    cost: "—",
    conversions: "—",
    adsClicks: "—",
    organicClicks: "112",
    organicImpressions: "16,400",
    organicCtr: "0.7%",
    averagePosition: "5.4",
    opportunityType: "Organic high impression but no paid campaign",
    priority: "Medium",
    recommendedAction: "Consider testing a paid campaign — strong organic demand is already validated.",
  },
  {
    id: "organic-ranking-opportunity-high-cost",
    searchTerm: "business email migration",
    organicQuery: "business email migration",
    matchType: "Broad match",
    cost: "$610",
    conversions: "7",
    adsClicks: "74",
    organicClicks: "22",
    organicImpressions: "3,840",
    organicCtr: "0.6%",
    averagePosition: "13.7",
    opportunityType: "Organic ranking opportunity with high Google Ads cost",
    priority: "High",
    recommendedAction: "Push this query into the top 10 organically — it could materially reduce paid reliance.",
  },
  {
    id: "paid-no-conversion-organic-exists",
    searchTerm: "email app free trial",
    organicQuery: "email app free trial",
    matchType: "Broad match",
    cost: "$184",
    conversions: "0",
    adsClicks: "29",
    organicClicks: "37",
    organicImpressions: "2,960",
    organicCtr: "1.3%",
    averagePosition: "9.2",
    opportunityType: "Paid no conversion but organic query exists",
    priority: "Medium",
    recommendedAction: "Consider pausing paid here — organic is already capturing this intent.",
  },
];

// ---------------------------------------------------------------------------
// Dashboard date range — mock labels only, no real filtering at this stage
// ---------------------------------------------------------------------------

export const mockDateRangeSummaryLabels: Record<string, string> = {
  last_7_days: "Showing mock data for the last 7 days",
  last_30_days: "Showing mock data for the last 30 days",
  last_90_days: "Showing mock data for the last 90 days",
  custom: "Custom range — placeholder only, real filtering arrives in a later stage",
};
