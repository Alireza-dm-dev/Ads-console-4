# Roadmap

> **Note:** `CLAUDE.md` and several module READMEs reference "the roadmap"
> repeatedly, but no roadmap document exists in this repository. This file is
> an **inferred roadmap**, reconstructed from the current state of the code,
> comments, and READMEs — not a copy of an authoritative plan. TODO: replace
> the inferred sections with the real staged plan if one exists outside the repo.

## 1. What appears already built

- **Project foundation** — Next.js 16 + TypeScript + Tailwind v4 + shadcn/ui
  on `@base-ui/react`, ESLint flat config, module/registry architecture
  (`/modules`, `/config`), shared sidebar layout for the `(app)` route group.
- **Database schema** — `prisma/schema.prisma` models 14 entities (User,
  Account, Brand, Integration, DataSource, MetricSnapshot, BrandDailyKpi,
  Dashboard, DashboardWidget, Rule, Insight, Report, QueryComparison,
  CampaignContext) with enums, JSON flex-columns, indexes, and relations.
  Seven migrations applied. Seed script populates a working demo dataset.
- **Brand/multi-client scoping foundation** — `Brand` model added as a layer
  between `User` and the marketing-data tables, with `brandId` threaded
  through 8 models (additive alongside `userId`). See [DECISIONS.md](./DECISIONS.md).
- **Dashboard page (live data)** — the most complete feature page:
  section-based widget board (`first-glance`, `ai-insights`,
  `google-ads-health`, `ga4-performance`, `search-console-opportunities`,
  `paid-vs-organic`), rendered from `dashboardWidgetRegistry` via
  `WidgetRenderer`. **Now shows live data** from GA4, Search Console, and
  Google Ads via `getDashboardMetrics()` and `getGoogleAdsCampaignTableData()`
  in `modules/dashboard/actions.ts`, supporting 7/30/90-day date ranges
  (URL `?range=last_7_days|last_30_days|last_90_days`). Falls back to "no
  data" placeholders per card when synced data is absent. Interactive
  customization layer (`DashboardWidgetBoard` + `WidgetCustomizeBar`):
  show/hide, reorder, and inline rename, currently **session-only**
  (in-memory `useState`, resets on reload — intentionally not persisted yet).
- **Rules — data layer + full UI** — `modules/rules/actions.ts` has real CRUD
  functions (`getRules`, `getRuleById`, `createRule`, `updateRule`,
  `toggleRuleActive`, `deleteRule`) against Prisma, with validation in
  `modules/rules/validation.ts`. The `/rules` page now consumes this via
  `RulesTable` (create/edit/delete, status toggle) — **no longer a
  `<PlaceholderPage>`**.
- **Insights — list UI (mock data)** — the `/insights` page renders
  `InsightCard`s over mock data — **no longer a `<PlaceholderPage>`**.
  `modules/insights/actions.ts` also has a real `getInsightsByBrand()` reader
  against the `Insight` table, not yet wired into this page (type-shape
  mismatch between mock `InsightSummary` and DB-backed `InsightListItem`).
- **First real rule-trigger → Insight pipeline (Search Console only)** —
  `modules/rules/evaluation.ts` (`evaluateSearchConsoleRulesForBrand`,
  `evaluateRulesPreviewAction`) evaluates active Search Console rules against
  `MetricSnapshot` rows; `modules/insights/actions.ts`'s
  `createInsightsFromTriggeredRulesAction()` writes the results as `Insight`
  rows (de-duplicated). Exercised via a temporary, nav-less debug page at
  `/rules/preview`. Not yet generalized to other `RuleDataSourceType`s or
  moved into `opportunity-detection`/`trend-detection`.
- **Google OAuth + integrations (fully working)** —
  `app/api/auth/google/start/route.ts` and
  `app/api/auth/google/callback/route.ts` handle the full OAuth flow.
  `lib/encryption.ts` encrypts tokens at rest; `lib/oauth-state.ts` handles
  CSRF. `/connect-google` is a full working page: connect Google account,
  select GA4 properties / SC sites / Ads accounts, trigger manual sync,
  disconnect. `Integration` rows transition to `CONNECTED` with encrypted
  tokens. Token refresh is implemented in `modules/integrations/oauth-actions.ts`.
- **Data ingestion (all three platforms)** — complete sync implementations:
  - `modules/integrations/ga4/index.ts` — GA4 Data API: landing-page×channel
    breakdown + property-level daily totals → `MetricSnapshot` + `BrandDailyKpi`
  - `modules/integrations/search-console/index.ts` — Search Analytics API:
    date×query×page → `MetricSnapshot` + `BrandDailyKpi`
  - `modules/integrations/google-ads/index.ts` — Google Ads REST API:
    campaign + search term metrics → `MetricSnapshot` + `BrandDailyKpi`
  - All platforms enforce explicit `lookbackDays` (throw if missing), use
    per-day API iteration to avoid row-limit truncation, and upsert to
    prevent duplicates.
- **Daily cron sync** — `app/api/cron/daily-sync/route.ts` (POST, requires
  `Authorization: Bearer <CRON_SECRET>`) syncs all three platforms with
  90-day lookback for all active brands. `maxDuration: 300`.
- **BrandDailyKpi layer** — pre-aggregated daily rollup table (one row per
  brand/date/source). Written by all three sync functions (try/catch,
  non-blocking). **Not yet read by the dashboard** — the dashboard still
  aggregates `MetricSnapshot` directly.
- **Backfill tooling** —
  `modules/integrations/backfill/full-backfill.ts` (calls live sync APIs for
  90 days) and `kpi-backfill.ts` (rebuilds KPI from existing MetricSnapshot).
  Both manual-run, idempotent.
- **Campaign optimizer (fully working)** — `/campaign-optimizer` page with
  dedicated module (`modules/campaign-optimizer/`). `actions.ts` aggregates
  Google Ads campaign/search-term/keyword data from MetricSnapshot; `engine.ts`
  is a pure-logic analysis engine that produces typed recommendations
  (`CampaignOptimizerResult`). `context-actions.ts` provides CRUD for
  `CampaignContext` rows (user-editable campaign purpose/target/CPA context).
  UI components: `campaign-optimizer-view.tsx`, `campaign-summary-card.tsx`,
  `recommendation-table.tsx`, `campaign-context-editor.tsx`. Supports
  7/30/90-day date ranges. The `CampaignContext` model was added in migration
  `20260627215932_add_campaign_context`.
- **AI chatbot (working)** — `/chatbot` page with client-side chat UI.
  `modules/chatbot/context.ts` builds a compact, token-safe summary of GA4,
  Search Console, and Google Ads data for the active brand.
  `modules/chatbot/prompt.ts` wraps it with grounding rules (never invent
  metrics). `app/api/chatbot/route.ts` proxies to OpenAI (`gpt-4o-mini` by
  default, configurable via `OPENAI_CHAT_MODEL` env var). Supports 1/7/30/90-day
  date ranges and shows per-platform data availability.
- **Performance page** — `/performance` uses the dashboard widget system
  (`DashboardShell`, `DashboardWidgetBoard`) scoped to platform-specific
  sections (Google Ads, GA4, Search Console).
- **Navigation** — `config/navigation.ts` is a live registry driving
  `components/app-sidebar.tsx`; 11 routes exist across two groups ("Analyze"
  and "Configure"), rendering as placeholders or real UI — see above.
- **Visual design system for the dashboard** — OKLCH theme tokens plus a
  dashboard-specific "glassmorphism" layer (`--glass-*`, `--tint-*`,
  `--atmosphere-*`) scoped to `.dashboard-shell`. See [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md).

## 2. What seems incomplete

- **2 of 11 feature pages are still placeholders**: `/onboarding` and
  `/query-comparison` still render `<PlaceholderPage>`. `/dashboard`,
  `/performance`, `/connect-google`, `/rules`, `/insights`, `/reports`,
  `/settings`, `/campaign-optimizer`, and `/chatbot` are **no longer
  placeholders** — see §1. (`/reports` is a real, fully interactive UI but
  still runs on mock data, not live `Report` rows; `/settings` is fully
  DB-backed.)
- **BrandDailyKpi is written but not read** — all three sync functions write
  pre-aggregated daily KPI rows into `BrandDailyKpi`, but the dashboard
  (`modules/dashboard/actions.ts`) still aggregates `MetricSnapshot` directly.
  The KPI table exists as write-only infrastructure awaiting the dashboard
  migration.
- **AI layer is partial** — the chatbot is live (OpenAI SDK, `gpt-4o-mini`),
  but AI-powered insight explanation (`modules/insights/ai-analysis`) is still
  an empty/placeholder subfolder. The chatbot answers questions grounded in
  real data but doesn't feed into the rules → insights pipeline.
- **No auth/session layer** — `getCurrentUserId()` / `getActiveBrandId()`
  are explicit single-row stand-ins; `NEXTAUTH_*` env vars are placeholders.
- **Empty registries** — `config/dashboard.ts` and `config/rules.ts` export
  empty arrays (`never[]` / `RuleDefinition[]`), waiting for their respective
  build stages.
- **No brand switcher / brand management UI** — the `Brand` model and
  `brandId` scoping exist at the data layer only; per the explicit scope of
  that change, no UI was built (see [DECISIONS.md](./DECISIONS.md)).
- **No tests** — no framework, no config, no test files anywhere in the
  inspected tree.
- **Dashboard customization is session-only** — `DashboardWidgetBoard`
  intentionally keeps `WidgetOverrides` in memory; persisting them to
  `DashboardWidget` rows is an acknowledged follow-up (the override shape —
  `visible`/`order`/`title` — already mirrors the DB columns for that reason).

## 3. Suggested next development phases

These follow the dependency order implied by the code itself (data → rules →
AI → dashboard → marketer, and "schema before UI before AI"):

1. ~~**Auth/session layer**~~ — `getCurrentUserId()` / `getActiveBrandId()`
   are still single-operator stand-ins. Replace with a real session mechanism
   (the `Account` model is already NextAuth/Auth.js-shaped) before supporting
   multi-user access.
2. ~~**Google OAuth + integrations**~~ — **done**: full OAuth flow, token
   encryption, token refresh, `/connect-google` UI, all three platform
   connections working.
3. ~~**Data ingestion**~~ — **done**: GA4, Search Console, and Google Ads
   sync implementations write `MetricSnapshot` rows (+ `BrandDailyKpi`).
   Daily cron and manual sync both use 90-day lookback with per-day iteration.
4. **Rules UI** — **done**: `/rules` now renders `RulesTable` against
   `modules/rules/actions.ts`'s CRUD layer. Remaining: `config/rules.ts`'s
   `defaultRuleRegistry` is still unpopulated (TODO: confirm whether the `/rules`
   UI needs it, given `prisma/seed.ts` seeds default rules directly).
5. **Insight generation** — **started**: `modules/rules/evaluation.ts` +
   `modules/insights/actions.ts`'s `createInsightsFromTriggeredRulesAction()`
   turn triggered Search Console rules into `Insight` rows, exercised via a
   temporary `/rules/preview` debug page. Remaining: generalize beyond Search
   Console, and/or move into `modules/insights/opportunity-detection`/
   `trend-detection` as originally planned.
6. **AI chatbot** — **done**: `/chatbot` is live with OpenAI integration.
   `modules/chatbot/` builds a brand analytics context summary and
   `app/api/chatbot/route.ts` proxies to OpenAI (`gpt-4o-mini`). Grounding
   rules prevent the LLM from inventing metrics.
7. **Campaign optimizer** — **done**: `/campaign-optimizer` with a full
   analysis engine (`modules/campaign-optimizer/engine.ts`), dedicated
   components, and `CampaignContext` CRUD for user-editable campaign context.
8. **AI insight explanation layer** — wire `modules/insights/ai-analysis` to
   an LLM provider to explain/summarize/prioritize insights — *never* to
   detect them directly (per the stated guiding principle). The chatbot
   proves OpenAI integration works; this step applies it to the rules →
   insights pipeline.
9. **Reports** — `modules/reports/{daily,weekly,client-report}` generation
   against real `Insight`/`MetricSnapshot` data. Report export libraries
   (`jspdf`, `jspdf-autotable`, `xlsx`) are already installed.
10. **Query comparison** — real paid-vs-organic matching
    (`modules/query-comparison`, `QueryComparison` model, `QueryMatchType`/
    `QueryComparisonCategory` enums already defined).
11. **Persist dashboard customization** — move `WidgetOverrides` from
    `DashboardWidgetBoard`'s in-memory state into `DashboardWidget` rows.
12. **Brand switcher UI** — once there's more than one brand's worth of real
    data to switch between, build the UI on top of the existing `brandId`
    scoping foundation.

TODO: confirm this ordering against the actual product roadmap if one exists
outside this repository — the order above is inferred from code structure and
comments, not stated explicitly anywhere.

## 4. Known bugs or technical debt if visible

No functional bugs were observed (the audit was read-only; `build`/`lint`
were reported clean as of the last session). Visible technical debt / things
to watch:

- **`userId` + `brandId` coexistence** — 8+ models now carry both fields
  (additive design to avoid breaking existing single-operator code). Future
  CRUD code must keep them consistent; nothing currently enforces
  `model.userId === model.brand.userId` beyond convention.
- **`getCurrentUserId()` / `getActiveBrandId()` "first row" stubs** — will
  silently misbehave the moment a second user or brand exists with real data;
  must be replaced *everywhere* they're used, not just in `rules/actions.ts`.
- **`BrandDailyKpi` is write-only** — all three sync functions write
  pre-aggregated KPI rows, but the dashboard still reads `MetricSnapshot`
  directly. Either migrate the dashboard to read from `BrandDailyKpi` or
  remove the unused write path to reduce complexity.
- **Root `README.md`** is stock `create-next-app` boilerplate — not
  technical debt exactly, but actively misleading documentation debt.
- **No tests** — every refactor from here on is a manual-verification-only
  exercise (`build` + `lint` + manual browser check).
- **`.env` exists alongside `.env.example`** with real-looking local
  credentials; `.gitignore` covers `.env*` and `.git` now exists.
- **`CLAUDE.md` may lag behind** — TODO: verify that `CLAUDE.md`'s Database
  and Current Status sections reflect 14 models, 7 migrations, and the
  current set of live pages (dashboard, performance, connect-google, rules,
  insights, campaign-optimizer, chatbot).

## 5. Next safest steps

Lowest-risk, highest-leverage moves from the current state, roughly in order:

1. **Wire dashboard to `BrandDailyKpi`** — or remove the KPI write path.
   Currently all three sync functions write KPI rows that nothing reads,
   adding latency and complexity for no user-visible benefit.
2. **Extend rule evaluation beyond Search Console** — the rule-trigger →
   Insight pipeline currently only handles SC rules. Generalizing to GA4
   and Google Ads `RuleDataSourceType`s and surfacing results on the real
   `/insights` page is the next step toward the full "data → rules →
   AI → dashboard" pipeline.
3. **Wire AI insight explanation** — the chatbot proves OpenAI integration
   works; apply it to `modules/insights/ai-analysis` to explain/prioritize
   rule-triggered insights.
4. **Stand up the auth/session layer** — replace `getCurrentUserId()` /
   `getActiveBrandId()` stubs with a real session mechanism before
   supporting multi-user access.
5. **Add a minimal test setup** — the codebase now has real sync logic,
   aggregation, campaign analysis, chatbot, and cron endpoints with no
   automated tests.

TODO: validate this ordering with the project owner.
