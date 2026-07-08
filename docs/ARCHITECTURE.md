# Architecture

How the pieces fit together — read this before adding new code so it lands in
the right layer.

## 1. Folder responsibilities

| Folder | Responsibility | Notes |
|---|---|---|
| `app/` | Routing only (App Router). `app/page.tsx`/`app/layout.tsx` = public marketing home (no sidebar). `app/(app)/` = route group sharing one sidebar layout (`layout.tsx` + `components/app-sidebar.tsx`) for `/dashboard`, `/performance`, `/connect-google`, `/onboarding`, `/rules`, `/insights`, `/reports`, `/query-comparison`, `/campaign-optimizer`, `/chatbot`, `/settings`. `/rules` also has a temporary `rules/preview/` debug subroute not in the sidebar nav. `app/(app)/brand-actions.ts` is a Server Action for brand switching. | Pages should stay thin — compose from `/modules` and `/config`, not contain business logic. |
| `app/api/` | Route Handlers. `app/api/auth/google/{start,callback}/` — Google OAuth flow. `app/api/chatbot/route.ts` — POST endpoint proxying user messages to OpenAI with brand analytics context. `app/api/cron/daily-sync/` — daily metric sync (POST, requires `Bearer <CRON_SECRET>`). `app/api/debug/search-console/` — GET debug/connectivity check for SC integration. | Mirror this structure for any future Route Handlers. |
| `components/` | Generic, app-wide UI. `components/ui/*` = shadcn primitives (Badge, Button, Card, Input, Separator, Sheet, Sidebar, Skeleton, Tooltip). `app-sidebar.tsx` and `placeholder-page.tsx` are app-specific shared shells. | Domain-specific UI belongs in its owning module instead (e.g. dashboard widgets live in `modules/dashboard/widgets`). |
| `config/` | Registries that pages render from instead of hardcoded markup: `navigation.ts` (sidebar, live), `dashboard.ts` (sections, placeholder/empty), `integrations.ts` (platform list), `rules.ts` (default rules, placeholder/empty), `widgets.ts` (re-export of the dashboard's widget registry). | "Add an entry here" should be the way to add a route/section/integration/rule/widget — not editing page markup. |
| `modules/` | Domain logic — the heart of the app. One folder per domain: `integrations`, `dashboard`, `rules`, `reports`, `insights`, `query-comparison`, `campaign-optimizer`, `chatbot`. Each has its own `types.ts`, and (where built out) `README.md`, `actions.ts`, `widgets/`, `layouts/`, `mock-data.ts`, `widget-config.ts`. | See §5 "Business logic location" below. |
| `lib/` | Cross-cutting infrastructure: `prisma.ts` (client singleton via driver adapter), `brand.ts` (active brand resolver), `encryption.ts` (AES-256-GCM token encryption), `oauth-state.ts` (OAuth CSRF), `utils.ts` (`cn()` class-merge helper for shadcn), `generated/` (Prisma client output — **generated, do not hand-edit**). | Always import Prisma via `@/lib/prisma`, never `lib/generated/prisma` directly. |
| `prisma/` | `schema.prisma` (data model), `seed.ts` (demo data), `migrations/` (applied migrations). | See [PROJECT_CONTEXT_FOR_AI.md](./PROJECT_CONTEXT_FOR_AI.md) §7 for DB notes. |
| `hooks/`, `server/`, `types/`, `utils/` | Thin scaffolding folders, each with a README defining its *intended* future scope (cross-module hooks, cross-cutting server infra, app-wide shared types, generic helpers). All effectively empty at this stage. | Don't put domain-specific code here — it has an owning module. |
| `public/` | Static assets. Currently only the default `create-next-app` SVGs — no real brand/product assets yet. | |

## 2. Data flow

The end-to-end flow (per `modules/README.md`'s stated principle):

```
Google Ads / GA4 / Search Console
        │  OAuth via Integration/DataSource (LIVE)
        │  Sync: per-day API calls → upsert
        ▼
   MetricSnapshot rows  (raw-ish metrics, one row per entity per day)
        │                 ├── also writes BrandDailyKpi (pre-aggregated,
        │                 │   not yet read by dashboard)
        ├─────────────────┬──────────────────────────────┐
        ▼                 ▼                              ▼
   Dashboard          Campaign Optimizer              Chatbot
   getDashboardMetrics() getCampaignOptimizerData()   buildBrandAnalyticsContext()
   aggregates by range   aggregates Ads campaigns/    → compact summary → OpenAI
   → live metric cards   search terms/keywords        → grounded Q&A (LIVE)
        │                 + CampaignContext rows
        │                 → pure-logic engine
        │                 → recommendations (LIVE)
   ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ (below this line: partially built)
        │
        ▼
   Rule evaluation      (modules/rules — thresholds turn metrics into Insights)
        │                 SC rules working; GA4/Ads rules not yet implemented
        ▼
   Insight rows         (structured findings; sourceData = small summarized figures)
        │
        ▼
   AI explanation layer (modules/insights/ai-analysis — not yet built;
        │                explains/prioritizes, never detects)
        ▼
   Marketer decides
```

**Current reality vs. intended flow:**
- The **ingestion → MetricSnapshot → dashboard** path is **fully live** for
  all three platforms. Sync functions in `modules/integrations/{ga4,search-console,google-ads}/`
  call the respective Google APIs per-day, upsert `MetricSnapshot` rows, and
  write `BrandDailyKpi` rollups (try/catch, non-blocking). The dashboard
  reads `MetricSnapshot` directly via `modules/dashboard/actions.ts`.
- The **daily cron** at `app/api/cron/daily-sync/route.ts` syncs all three
  platforms with 90-day lookback for all active brands. Manual sync is also
  available from `/connect-google`.
- A first real **rule-trigger → Insight** slice exists for Search Console:
  `modules/rules/evaluation.ts` evaluates SC rules against `MetricSnapshot`
  rows; `modules/insights/actions.ts`'s `createInsightsFromTriggeredRulesAction()`
  writes results as `Insight` rows. Exercised via `/rules/preview` (temporary
  debug page). Not yet generalized to GA4/Ads rules.
- The **AI insight explanation step** is not built — but a **chatbot** is live:
  `modules/chatbot/` builds a brand analytics context summary (no AI calls),
  and `app/api/chatbot/route.ts` proxies to OpenAI (`gpt-4o-mini`). The
  chatbot answers questions grounded in real data but doesn't feed into the
  rules → insights pipeline.
- The **campaign optimizer** is live: `modules/campaign-optimizer/` aggregates
  Google Ads campaign/search-term/keyword data, runs a pure-logic analysis
  engine, and produces typed recommendations. `CampaignContext` rows supply
  user-editable campaign purpose/target/CPA context.
- The **dashboard** shows live data for metric cards and campaign tables,
  falling back to "no data" placeholders per widget when synced data is absent.
  Interactive customization (show/hide, reorder, rename) is session-only.
- The **performance page** reuses the dashboard widget system scoped to
  platform-specific sections (Google Ads, GA4, Search Console).
- The **rules data layer is real** (`modules/rules/actions.ts` does genuine
  Prisma CRUD) and has a real UI consumer: `/rules` renders `RulesTable`.

## 3. API structure

**Four API route groups exist:**

1. **`app/api/auth/google/{start,callback}/`** — Google OAuth flow.
   `start/` builds the Google OAuth URL (requesting Ads, GA4, and SC scopes)
   and redirects. `callback/` handles the response: exchanges the auth code
   for tokens, encrypts them via `lib/encryption.ts`, and upserts the
   `Integration` row with `status: CONNECTED`. Token refresh is handled by
   `modules/integrations/oauth-actions.ts`.

2. **`app/api/chatbot/route.ts`** — AI chatbot endpoint. POST-only,
   `maxDuration: 30`. Receives user messages + date range, builds a brand
   analytics context via `modules/chatbot/context.ts`, injects it into a
   system prompt via `modules/chatbot/prompt.ts`, and proxies to OpenAI
   (`gpt-4o-mini` by default, configurable via `OPENAI_CHAT_MODEL` env var).

3. **`app/api/cron/daily-sync/route.ts`** — daily metric sync. POST-only,
   requires `Authorization: Bearer <CRON_SECRET>`. Syncs GA4, Search Console,
   and Google Ads with 90-day lookback for all active brands. Each platform
   runs in `Promise.all` per brand, wrapped in try/catch so one failure
   doesn't block others. `maxDuration: 300`.

4. **`app/api/debug/search-console/route.ts`** — GET debug endpoint. Runs
   connectivity and token-validity checks against the Search Console
   integration. Not in the sidebar nav; intended for developer use only.

All other server-side data access goes through **plain async functions**
exported from a module's `actions.ts`. Server Actions (`"use server"`) are
used in `/connect-google` (sync/disconnect handlers), `/rules/preview`
(insight creation), and `app/(app)/brand-actions.ts` (brand switching).

**Implication for future work:** mirror `app/api/auth/google/**` for new
OAuth callbacks or webhooks, `app/api/cron/**` for new scheduled
endpoints, and `app/api/chatbot/**` for new AI-powered endpoints.

## 4. Auth structure

**Session/login layer not implemented; Google OAuth connection flow is fully
working.**
- `app/api/auth/google/start/route.ts` initiates the OAuth flow, requesting
  Ads, GA4, and SC scopes. `callback/route.ts` exchanges the auth code for
  tokens, encrypts them via `lib/encryption.ts` (AES-256-GCM), and upserts
  the `Integration` row with `status: CONNECTED`, encrypted access/refresh
  tokens, and expiry timestamp. `lib/oauth-state.ts` handles CSRF state.
- Token refresh is implemented in `modules/integrations/oauth-actions.ts`
  (`getValidGoogleAccessToken`) — automatically refreshes expired tokens
  using the encrypted refresh token before API calls.
- `/connect-google` is a full working page that links to
  `/api/auth/google/start`, displays connected platforms, allows DataSource
  selection (GA4 properties, SC sites, Ads accounts), triggers manual sync,
  and supports disconnection.
- `Account` model in `prisma/schema.prisma`, deliberately shaped to match the
  standard NextAuth/Auth.js Prisma adapter — its `Session`/
  `VerificationToken` companions are intentionally *not* modeled yet.
- `.env.example` lists `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
  `GOOGLE_REDIRECT_URI` (read by the OAuth routes), plus `CRON_SECRET` (read
  by the daily sync endpoint). `NEXTAUTH_*` vars remain placeholders.
- **Stand-in resolvers**: `getCurrentUserId()` (used across multiple modules)
  returns `prisma.user.findFirstOrThrow().id`, and `getActiveBrandId(userId)`
  (in `lib/brand.ts`) resolves from a cookie or falls back to the first
  brand. Both are single-operator placeholders — replace consistently when
  real auth lands.

TODO: write a dedicated auth plan once the approach is decided (NextAuth vs.
something else, which OAuth providers beyond Google, how `Brand`-switching
will interact with sessions).

## 5. Business logic location

**All domain/business logic lives in `/modules`**, organized by domain area —
this is the single most important architectural rule in the codebase
(`CLAUDE.md` explicitly separates it from `/app` routing and generic
`/components` UI). Within each module:

- `types.ts` — the module's domain types (and, where relevant, the
  Prisma-backed input types its `actions.ts` consumes, e.g. `RuleInput`)
- `README.md` — purpose, status, and design notes for that domain
- `actions.ts` (where built) — server-side CRUD as plain async functions
  against `prisma` (imported from `@/lib/prisma`)
- `validation.ts` (where built) — payload validation separate from CRUD
- Feature subfolders — e.g. `modules/dashboard/{widgets,layouts,metrics}`,
  `modules/insights/{ai-analysis,opportunity-detection,trend-detection}`,
  `modules/reports/{daily,weekly,client-report}`,
  `modules/rules/{components,custom-rules,default-rules}`,
  `modules/integrations/{ga4,google-ads,search-console,backfill}`,
  `modules/campaign-optimizer/{components}`,
  `modules/chatbot/` (flat: `context.ts`, `prompt.ts`, `types.ts`)

**Pages stay thin**: `app/(app)/dashboard/page.tsx`, for example, renders
`<DashboardShell><DashboardHeader/><DashboardWidgetBoard registry={...} sectionOrder={...}/></DashboardShell>`
— all the actual content comes from the module's registry and components, not
the page file. New features should follow this same shape: build the domain
logic and UI in the module, then compose it from a thin page.

## 6. Reusable component strategy

Two tiers:

1. **Generic UI primitives** — `components/ui/*`, generated/maintained via
   shadcn on `@base-ui/react`. These are the building blocks (Button, Card,
   Badge, Input, Sheet, Sidebar, Skeleton, Tooltip, Separator). Use
   `render={<Link href="..." />}` (and `nativeButton={false}` when the
   target isn't a native `<button>`) to render them as different elements —
   **this is the `@base-ui/react` pattern, not Radix's `asChild`**.
2. **Domain-specific reusable components** — live inside their owning
   module, organized by concern rather than dumped in a flat folder. The
   dashboard module is the clearest example of this maturing:
   - `modules/dashboard/widgets/` — per-widget-type renderers (`HealthTableWidget`,
     `OpportunityTableWidget`, `Ga4TableWidget`, `SourceBadge`, `EmptyState`,
     `MissingMockData`, …) plus the central `WidgetRenderer` type-switch
   - `modules/dashboard/layouts/` — arrangement components (`DashboardShell`,
     `DashboardHeader`, `DashboardSection`, `DashboardWidgetBoard`,
     `WidgetCustomizeBar`, `DateRangeSelector`) that decide *where* things
     sit, deferring *what renders* to `WidgetRenderer`
   - `modules/dashboard/metrics/` — metric-related helpers

   The pattern: **registry/config decides *what* exists, layout components
   decide *where* it sits, renderer components decide *how* it looks** — keep
   these concerns separated when building out the other modules
   (`rules`, `insights`, `reports`, `query-comparison`) to match.

`components/placeholder-page.tsx` is a special-purpose shared shell used by
every not-yet-built feature page — replace it page-by-page as each feature
gets built, following the dashboard's module-first pattern rather than
writing bespoke page-level markup.
