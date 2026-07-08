# Integrations module

Each subfolder represents one external data platform the app connects to:

- `google-ads/` — Google Ads campaigns, keywords, search terms, spend
- `ga4/` — Google Analytics 4 properties, sessions, conversions
- `search-console/` — Search Console queries, pages, impressions, CTR

## Why this shape

Every platform follows the same contract (defined in `types.ts`): connect,
fetch, and normalize data into the app's own `MetricSnapshot` shape. That
keeps `dashboard`, `rules`, and `insights` working against one consistent
data shape no matter which platform the numbers came from.

This is also where future platforms plug in — Meta Ads, LinkedIn Ads, Google
Business Profile, Ahrefs, Semrush, Smartlead, CRM, call tracking — each as
its own sibling folder implementing the same `IntegrationModule` contract.

## Status

Foundation stage only. No real API calls, OAuth, or data fetching exist yet —
each platform folder currently exports a placeholder descriptor so the
registry and UI have something to render against.
