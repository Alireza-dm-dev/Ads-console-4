# Features

A feature-level inventory — what works, what's half-built, what's missing,
and where the code already hints at what's coming. Cross-reference
[ROADMAP.md](./ROADMAP.md) for build ordering and [ARCHITECTURE.md](./ARCHITECTURE.md)
for how each piece fits together.

## 1. Existing features

These work today against real (if mock or seeded) data:

- **Marketing/intro home page** (`app/page.tsx`) — public landing page
  outside the sidebar, describing the four headline capabilities
  (customizable dashboard, editable insight rules, query comparison,
  AI-explained insights).
- **Sidebar navigation** (`components/app-sidebar.tsx` driven by
  `config/navigation.ts`) — all 11 internal routes are registered and
  reachable: Dashboard, Performance, Connect Google, Rules, Insights,
  Reports, Query Comparison, Campaign Optimizer, Chatbot, Settings, plus
  Onboarding.
- **Dashboard page — live/DB-backed data with mock-data fallback, fully
  interactive** (by far the most built feature):
  - Six rendered sections: First glance, AI insights, Google Ads health, GA4
    performance, Search Console opportunities, Paid vs. organic comparison —
    composed from `dashboardWidgetRegistry` via `DashboardWidgetBoard` →
    `DashboardSection` → `WidgetRenderer`.
  - `app/(app)/dashboard/page.tsx` pulls live data from
    `modules/dashboard/actions.ts` (`getDashboardMetrics()`,
    `getGoogleAdsCampaignTableData()`, `getQueryComparisonData()`,
    `getSourceMediumData()`), backed by synced GA4/Search Console/Google Ads
    `MetricSnapshot` rows. `WidgetRenderer` falls back to mock cards from
    `modules/dashboard/mock-data.ts` (or a "no data" `MissingMockData` state)
    per widget when live data isn't available — metric cards, tables
    (`HealthTableWidget`, `OpportunityTableWidget`, `Ga4TableWidget`),
    insight-card lists, a query-comparison preview table, source badges,
    empty states.
  - **Interactive customization** — a "Customize layout" toggle reveals a
    per-widget toolbar (`WidgetCustomizeBar`) supporting: hide/restore (with
    a "Hidden in this section" chip strip to bring widgets back), reorder
    (move up/down within a section), and inline rename. Backed by an
    in-memory `WidgetOverrides` map (`visible`/`order`/`title`) that mirrors
    the eventual `DashboardWidget` database columns — **session-only by
    design** (resets on reload; persistence is an acknowledged follow-up).
  - Date-range selector in the header (`DateRangeSelector`).
  - Dashboard-specific "glassmorphism" visual treatment (see [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)).
- **Rules — full CRUD UI** (`modules/rules/actions.ts` +
  `modules/rules/validation.ts` + `/rules` page) — real, working
  Prisma-backed functions: `getRules`, `getRuleById`, `createRule`,
  `updateRule`, `toggleRuleActive`, `deleteRule`, with input validation and
  ownership checks (`requireOwnedRule`). The `/rules` page consumes this
  directly via `RulesTable` (create/edit/toggle/delete) — **no longer a
  `<PlaceholderPage>`**.
- **Settings** — `/settings` is DB-backed, not a placeholder: live
  integration connection states and data sources
  (`modules/integrations/actions.ts`), plus brand create/rename/archive
  (`app/(app)/brand-actions.ts`).
- **Google OAuth + integrations** — full OAuth flow
  (`app/api/auth/google/start`, `app/api/auth/google/callback`, plus a
  dedicated Search Console start/callback pair), with token encryption at
  rest. `/connect-google` connects an account, lets the user select GA4
  properties / Search Console sites / Google Ads accounts, and trigger sync.
- **Data ingestion (GA4, Google Ads, Search Console)** — sync modules in
  `modules/integrations/{ga4,google-ads,search-console}` write
  `MetricSnapshot` (and `BrandDailyKpi`) rows from each platform's API. A
  daily cron sync (`app/api/cron/`) runs all three on a schedule.
- **API layer** — `app/api/` includes `auth` (Google OAuth start/callback
  routes), `chatbot`, `cron` (daily sync), and `debug` route groups.
- **Database schema + seed data** — a fully modeled, migrated schema (see
  [ARCHITECTURE.md](./ARCHITECTURE.md) §1/§2) with a seed script that creates
  a working demo dataset: 1 user, 1 brand ("Demo Brand"), 3 integrations
  (`NOT_CONNECTED`), 1 dashboard with 10 widgets, 6 default rules.
- **Brand/multi-client data foundation** — `Brand` model + `brandId` scoping
  across 8 models, migrated and seeded (data-layer only — see
  [DECISIONS.md](./DECISIONS.md) for what was deliberately left out).

## 2. Partially built features

- **Reports** — `/reports` is no longer a `<PlaceholderPage>`; it renders a
  full interactive UI (filters, add report/activity sheets, detail view,
  session-storage persistence) but against mock data
  (`modules/reports/mock-data.ts`), not live `Report` rows.
  `modules/reports/{daily,weekly,client-report}` generation logic is still
  absent.
- **Dashboard customization persistence** — the interaction layer is fully
  built and working, but intentionally stops at session-only state. The data
  shape (`WidgetOverrides`) was deliberately designed to mirror
  `DashboardWidget` columns so wiring it to the database later is a
  "change where the data comes from / goes to" task, not a redesign.
- **Brand scoping** — the schema/data foundation is in place and seeded, but
  there is no brand-switcher UI, no brand-management UI, and the
  `getCurrentBrandId()` resolver is a single-row stand-in. The feature is
  "ready to be built on", not "usable" yet.

## 3. Missing features

Everything downstream of "real connected data" is absent, by design (the
foundation stage explicitly precedes it):

- **Rule evaluation engine** — nothing currently turns `Rule` rows + metrics
  into `Insight` rows (`modules/insights/opportunity-detection`,
  `trend-detection` are placeholder subfolders).
- **AI explanation layer** — `modules/insights/ai-analysis` is still an
  empty/placeholder subfolder. The chatbot (`app/api/chatbot/`) already uses
  `OPENAI_API_KEY`, but that integration doesn't feed into the rules →
  insights pipeline yet.
- **Query comparison matching** — `/query-comparison` is a placeholder; the
  `QueryComparison` model and its enums (`QueryMatchType`,
  `QueryComparisonCategory`) exist, but nothing populates or matches rows yet
  (only a static mock preview renders on the dashboard).
- **Onboarding flow** — `/onboarding` is a placeholder.
- **Auth / sessions** — no real login, no session handling; see
  [ARCHITECTURE.md](./ARCHITECTURE.md) §4.
- **Tests** — no framework, no files.

## 4. Future feature ideas if obvious

These aren't promises — they're directions the existing code visibly leaves
room for, worth keeping in mind when designing adjacent features:

- **More integration platforms** — `IntegrationPlatform` enum already
  includes `META_ADS`, `LINKEDIN_ADS`, `GOOGLE_BUSINESS_PROFILE`, `OTHER`
  beyond the three named in the MVP description; `config/integrations.ts`'s
  doc comment explicitly lists Meta Ads, LinkedIn Ads, GBP, Ahrefs, Semrush,
  Smartlead, and CRM/call-tracking as candidates for "add an entry + a module".
- **Multiple dashboards per brand** — the schema supports many `Dashboard`
  rows per `Brand` (with an `isDefault` flag); only one is seeded/used today.
- **Per-brand independent everything** — once the brand switcher exists, the
  `brandId` scoping foundation supports running fully independent analyses
  per client/brand (the original motivating use case per the audit's example
  brand names: "British Engineers", "All Brains Clinic", "CUCCTV", "Twelfth
  Dream").
- **Insight lifecycle / triage** — `InsightStatus` enum
  (`NEW`/`ACKNOWLEDGED`/`RESOLVED`/`DISMISSED`) anticipates a workflow UI for
  marketers to triage surfaced insights, beyond just displaying them.
- **Severity/priority-driven surfacing** — `InsightSeverity`, `Priority`, and
  `InsightCategory` enums suggest filtering/sorting/highlighting UI that
  doesn't exist yet.

TODO: confirm any of the above against an actual product backlog if one
exists outside this repo — these are inferences from schema/registry design,
not stated commitments.
