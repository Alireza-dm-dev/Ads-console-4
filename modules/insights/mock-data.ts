/**
 * Mock insight data for the /insights page.
 *
 * Shaped exactly like `InsightSummary` from `./types` (itself a mirror of the
 * eventual `Insight` database table), so this can later be swapped for real
 * rows from rule evaluation + AI explanation without changing how
 * `InsightCard` or the page consumes it.
 */

import type { InsightSummary } from "./types";

export const mockInsights: InsightSummary[] = [
  {
    id: "perf-warning-search-conversion-rate",
    type: "performance_warning",
    title: "Conversion rate dropped 32% on Search campaigns",
    explanation:
      "Over the last 7 days, the Search network's conversion rate fell from 4.1% to 2.8% while spend held steady — most of the decline is concentrated in the \"Brand - Email App\" campaign.",
    severity: "critical",
    recommendedAction:
      "Review recent ad copy or landing page changes on the \"Brand - Email App\" campaign and check for tracking issues before adjusting bids.",
    relatedMetrics: ["Conversion rate", "Spend", "Conversions"],
  },
  {
    id: "seo-opportunity-email-migration-tool",
    type: "seo_opportunity",
    title: "\"email migration tool\" ranks organically with no paid coverage",
    explanation:
      "Search Console shows this query earning impressions at an average position of 6.2 with a 3.1% CTR, but no active ad group currently targets it.",
    severity: "info",
    recommendedAction:
      "Add \"email migration tool\" as a keyword to the relevant ad group and monitor CPC against its organic performance.",
    relatedMetrics: ["Impressions", "Average position", "CTR"],
  },
  {
    id: "paid-search-waste-zero-conversion-terms",
    type: "paid_search_waste",
    title: "3 search terms spent $210 with zero conversions in 30 days",
    explanation:
      "The terms \"free email client\", \"email app reviews\", and \"best inbox app\" together account for $210 in spend over the last 30 days without producing a single conversion.",
    severity: "critical",
    recommendedAction: "Add these search terms as negative keywords or pause the ad groups serving on them.",
    relatedMetrics: ["Spend", "Conversions", "Cost per conversion"],
  },
  {
    id: "landing-page-issue-pricing-bounce-rate",
    type: "landing_page_issue",
    title: "Bounce rate on /pricing rose 18% week over week",
    explanation:
      "GA4 shows the /pricing landing page's bounce rate climbed from 41% to 59% after last week's redesign, with engaged sessions falling sharply on mobile.",
    severity: "warning",
    recommendedAction:
      "Compare the current /pricing layout against the prior version and check mobile load time and above-the-fold messaging.",
    relatedMetrics: ["Bounce rate", "Engaged sessions", "Sessions"],
  },
  {
    id: "content-opportunity-cold-email-subject-lines",
    type: "content_opportunity",
    title: "A high-traffic blog post has no clear next step",
    explanation:
      "\"50 Cold Email Subject Lines That Get Replies\" brought in 1,240 organic sessions last month but has no call-to-action linking to a relevant feature page.",
    severity: "info",
    recommendedAction:
      "Add a contextual call-to-action linking this post to the email templates feature page and track click-through.",
    relatedMetrics: ["Sessions", "Engaged sessions", "Click-through rate"],
  },
  {
    id: "tracking-issue-checkout-conversion-gap",
    type: "tracking_issue",
    title: "Possible conversion tracking gap on the checkout page",
    explanation:
      "GA4 sessions reaching /checkout/complete dropped to near zero starting 4 days ago, while Google Ads still reports a small number of conversions for the same period — the two sources have diverged.",
    severity: "warning",
    recommendedAction:
      "Verify the GA4 conversion event and the Google Ads conversion tag are both still firing on the checkout confirmation page.",
    relatedMetrics: ["Conversions", "Sessions", "Event count"],
  },
  {
    id: "budget-suggestion-brand-campaign-cap",
    type: "budget_suggestion",
    title: "Brand campaign hit its daily budget cap 5 days this week",
    explanation:
      "The \"Brand - Email App\" campaign reached its daily budget limit before midnight on 5 of the last 7 days, likely limiting impression share during peak hours.",
    severity: "warning",
    recommendedAction:
      "Consider increasing the daily budget for the \"Brand - Email App\" campaign or shifting budget from lower-performing campaigns.",
    relatedMetrics: ["Budget utilization", "Impression share", "Spend"],
  },
];
