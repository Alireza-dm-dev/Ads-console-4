/**
 * Mock report data for the Reports page — stand-ins for `Report` rows until
 * report generation (`modules/reports/{monthly,weekly,client-report}`) is
 * connected to real `MetricSnapshot`/`Insight` data.
 */
import type { ManualActivity, ReportListItem } from "./types";

export const mockReports: ReportListItem[] = [
  {
    id: "monthly-2026-06",
    cadence: "monthly",
    periodStart: "2026-06-10",
    periodEnd: "2026-06-10",
    headline: "Steady month with a small lift in organic clicks",
    summary:
      "Sessions and conversions tracked close to the monthly average. Organic clicks from Search Console ticked up slightly while paid spend stayed flat.",
    status: "ready",
    keyMetrics: [
      { label: "Sessions", value: "1,284", delta: "+4.2%", trend: "up" },
      { label: "Conversions", value: "38", delta: "-1.1%", trend: "down" },
      { label: "Ad spend", value: "$412", delta: "+0.8%", trend: "up" },
    ],
  },
  {
    id: "weekly-2026-06-01-to-2026-06-07",
    cadence: "weekly",
    periodStart: "2026-06-01",
    periodEnd: "2026-06-07",
    headline: "Conversions up 12% week over week",
    summary:
      "This week's performance improved across paid and organic channels compared to the previous 7-day period, driven mainly by the pricing page update that shipped on Monday.",
    status: "ready",
    keyMetrics: [
      { label: "Conversions", value: "256", delta: "+12.0%", trend: "up" },
      { label: "Sessions", value: "8,940", delta: "+6.5%", trend: "up" },
      { label: "Cost per conversion", value: "$9.80", delta: "-3.4%", trend: "down" },
    ],
  },
  {
    id: "client-2026-05",
    cadence: "client",
    periodStart: "2026-05-01",
    periodEnd: "2026-05-31",
    headline: "May performance summary for stakeholder review",
    summary:
      "A month-over-month overview combining paid search, organic search, and on-site engagement, formatted for sharing with the client.",
    status: "ready",
    keyMetrics: [
      { label: "Total sessions", value: "38,210", delta: "+8.1%", trend: "up" },
      { label: "Total conversions", value: "1,042", delta: "+5.3%", trend: "up" },
      { label: "Blended CPA", value: "$14.20", delta: "+1.2%", trend: "up" },
    ],
  },
  {
    id: "monthly-2026-06-draft",
    cadence: "monthly",
    periodStart: "2026-06-11",
    periodEnd: "2026-06-11",
    headline: "Draft — awaiting final metric sync",
    summary:
      "This report is still being assembled. Metrics will populate once this month's data finishes syncing from Google Ads and GA4.",
    status: "draft",
    keyMetrics: [],
  },
  {
    id: "weekly-2026-05-25-to-2026-05-31-failed",
    cadence: "weekly",
    periodStart: "2026-05-25",
    periodEnd: "2026-05-31",
    headline: "Generation failed — missing Search Console data",
    summary:
      "This report could not be completed because Search Console data for part of this period was unavailable. Reconnect the integration and retry generation.",
    status: "failed",
    keyMetrics: [],
  },
];

/**
 * Mock manual project activities — stand-ins for the eventual `ManualActivity`
 * (or similarly named) database rows. These will be matched to a report's
 * `periodStart`/`periodEnd` and included alongside its metrics and insights
 * once activity persistence and report generation are connected.
 */
export const mockManualActivities: ManualActivity[] = [
  {
    id: "activity-seo-meta-descriptions",
    type: "seo",
    title: "Updated meta descriptions for top 10 landing pages",
    description:
      "Rewrote meta titles and descriptions to better match high-intent search queries identified in Search Console.",
    date: "2026-06-09",
    owner: "Alex",
    relatedReportId: "weekly-2026-06-01-to-2026-06-07",
  },
  {
    id: "activity-google-ads-paused-terms",
    type: "google_ads",
    title: "Paused 12 zero-conversion search terms",
    description:
      "Reviewed the search terms report and paused keywords with high spend and no conversions over the last 30 days.",
    date: "2026-06-10",
    owner: "Jordan",
    relatedReportId: "monthly-2026-06",
  },
  {
    id: "activity-content-blog-post",
    type: "content",
    title: "Published new blog post: \"Email Migration Checklist\"",
    description: "Wrote and published a long-form guide targeting users searching for email migration tools.",
    date: "2026-06-08",
    owner: "Sam",
  },
  {
    id: "activity-technical-checkout-tracking",
    type: "technical",
    title: "Fixed checkout conversion tracking gap in GA4",
    description:
      "Diagnosed and patched a missing purchase event on the order confirmation page so conversions are no longer undercounted.",
    date: "2026-06-05",
    owner: "Alex",
    relatedReportId: "weekly-2026-06-01-to-2026-06-07",
  },
  {
    id: "activity-cro-pricing-test",
    type: "cro",
    title: "Launched A/B test on pricing page hero copy",
    description: "Started a 50/50 split test comparing the current hero headline against a benefit-led variant.",
    date: "2026-06-02",
    owner: "Jordan",
  },
  {
    id: "activity-analytics-newsletter-event",
    type: "analytics",
    title: "Configured GA4 custom event for newsletter signups",
    description: "Added and verified a custom event so newsletter signups are tracked separately from other form submissions.",
    date: "2026-05-28",
    owner: "Sam",
    relatedReportId: "weekly-2026-05-25-to-2026-05-31-failed",
  },
  {
    id: "activity-other-client-kickoff",
    type: "other",
    title: "Client kickoff call to review Q2 priorities",
    description: "Discussed upcoming campaign priorities and reporting expectations for the next quarter.",
    date: "2026-05-15",
    relatedReportId: "client-2026-05",
  },
];
