# Project Context for AI

A compact reference for any AI agent (Claude Code or otherwise) working in this
repository. Last updated from a project audit on 2026-06-28. Update it
whenever the architecture or phase changes — stale context is worse than none.

## 1. Project purpose

**Digital Marketing Second Mind MVP** — a digital-marketing analytics
assistant that connects Google Ads, GA4, and Google Search Console, then
turns that data into:
- a customizable, widget-based dashboard
- editable insight rules ("if this, then flag that")
- AI-explained insights
- a paid-vs-organic query comparison tool

**Guiding principle** (repeated throughout the codebase — treat it as a hard
constraint on design choices): *data and rules are the foundation; AI only
explains, summarizes, and prioritizes what the rules already detected — never
the other way around.* The intended pipeline is:
`Google data sources → rules detect patterns → AI explains → dashboard surfaces → marketer decides`.

## 2. Actual tech stack

- **Next.js 16.2.7** — App Router, Turbopack. **APIs differ from training
  data** — read `node_modules/next/dist/docs/` before writing Next.js code
  (per `AGENTS.md`).
- **React 19.2.4**, **TypeScript**
- **Tailwind CSS v4** — CSS-based config via `@import "tailwindcss"` in
  `app/globals.css`; there is **no `tailwind.config.js`**
- **shadcn/ui on `@base-ui/react`** (not Radix) — components use a `render`
  prop instead of `asChild`; style `base-nova`, neutral base color,
  `lucide-react` icons (see `components.json`)
- **Prisma 7** + `@prisma/adapter-pg` + `pg` — Prisma 7 requires a driver
  adapter; `datasource.url` in the schema is not used, the connection string
  comes from `prisma.config.ts` / `DATABASE_URL`
- **PostgreSQL**
- **Recharts** for charts
- **OpenAI SDK** (`openai` ^6.44.0) — powers the chatbot API route
  (`app/api/chatbot/route.ts`); model defaults to `gpt-4o-mini`
- **Report export**: `jspdf` + `jspdf-autotable` (PDF), `xlsx` (Excel)
- Styling utilities: `class-variance-authority`, `clsx`, `tailwind-merge`,
  `tw-animate-css`
- Tooling: **ESLint 9** (flat config, `eslint.config.mjs`), **`tsx`** (runs
  `prisma/seed.ts`)

A `.git` repository exists at this path — standard git operations work.

## 3. Folder map

```
app/                  Routes (App Router)
  (app)/              Sidebar-shared route group: dashboard, performance,
                      connect-google, onboarding, rules, insights, reports,
                      query-comparison, campaign-optimizer, chatbot, settings
                      (rules/ also has a temporary rules/preview/ debug
                      subroute, not in the sidebar nav)
                      brand-actions.ts — Server Action for brand switching
  api/auth/           Google OAuth start/callback Route Handlers
  api/chatbot/        Chatbot API — POST endpoint proxying to OpenAI
  api/cron/           daily-sync/ — daily metric sync cron endpoint
                      (POST with Authorization: Bearer <CRON_SECRET>)
  api/debug/          Debug endpoints (e.g. search-console/ connectivity check)
  page.tsx/layout.tsx Public marketing/intro home (no sidebar)
components/           app-sidebar, placeholder-page, components/ui/* (shadcn primitives)
config/               Registries: navigation, dashboard, integrations, rules, widgets
modules/              Domain logic: integrations, dashboard, rules, reports,
                      insights, query-comparison, campaign-optimizer, chatbot
                      — each with types.ts (and README.md where present)
  integrations/       Platform sync modules (ga4/, google-ads/, search-console/),
                      OAuth helpers, backfill/ (one-off data backfill scripts)
  campaign-optimizer/ Engine + actions + components for Google Ads campaign analysis
  chatbot/            Context builder + prompt + types for the AI chatbot
lib/                  prisma.ts (client singleton), brand.ts (active brand resolver),
                      encryption.ts, oauth-state.ts, utils.ts (cn helper),
                      generated/ (Prisma client output — do not edit)
prisma/               schema.prisma, seed.ts, migrations/ (7 migrations)
hooks/, server/,      Thin/empty scaffolding folders, each documented via its
types/, utils/        own README explaining intended future use
public/               Default create-next-app SVGs only — no real assets yet
```

## 4. Important files

| File | What it does |
|---|---|
| `prisma/schema.prisma` | The real data model (richly commented with rationale) — see [ARCHITECTURE.md](./ARCHITECTURE.md) for the model chain |
| `prisma/seed.ts` | Seeds one demo user, one "Demo Brand", 3 integrations, 1 dashboard (10 widgets), 7 default rules (incl. 1 temporary Search Console pipeline-verification rule) |
| `lib/prisma.ts` | Prisma client singleton — **always import the client from here**, never from `lib/generated/prisma` directly |
| `config/navigation.ts` | Live registry driving the sidebar — add a route here to add it to navigation |
| `config/dashboard.ts`, `config/rules.ts` | **Intentionally empty placeholders** awaiting later build stages |
| `config/widgets.ts` | Re-exports the widget registry that actually lives in `modules/dashboard/widget-config.ts` |
| `modules/rules/evaluation.ts` | Real Search Console rule-evaluation engine (`evaluateSearchConsoleRulesForBrand`, `evaluateRulesPreviewAction`, `TriggeredRuleResult`) — reads `MetricSnapshot` rows and evaluates active rules; no writes |
| `modules/insights/actions.ts` | Read-only `getInsightsByBrand()` plus a new write path, `createInsightsFromTriggeredRulesAction()`, which turns triggered Search Console rules into `Insight` rows (de-duplicated) |
| `app/(app)/rules/preview/page.tsx` | Temporary, nav-less debug page that runs `evaluateRulesPreviewAction()` and offers a button to run `createInsightsFromTriggeredRulesAction()` |
| `lib/encryption.ts` | AES-256-GCM encryption/decryption for OAuth tokens — used by the OAuth callback to encrypt access/refresh tokens before DB storage |
| `lib/oauth-state.ts` | OAuth CSRF state generation and validation |
| `lib/brand.ts` | `getActiveBrandId(userId)` — resolves the active brand for the current user (cookie-based, falls back to first brand) |
| `app/api/auth/google/start/route.ts`, `app/api/auth/google/callback/route.ts` | Google OAuth start/callback Route Handlers — initiate OAuth flow, handle callback, encrypt tokens, write `Integration` rows with `CONNECTED` status |
| `app/api/cron/daily-sync/route.ts` | Daily cron endpoint — syncs GA4, GSC, and Google Ads metrics (90-day lookback) for all active brands. Requires `Authorization: Bearer <CRON_SECRET>` |
| `modules/integrations/ga4/index.ts` | GA4 property listing, DataSource selection, and metric sync (landing-page + property-day totals → MetricSnapshot + BrandDailyKpi) |
| `modules/integrations/search-console/index.ts` | Search Console site listing, DataSource selection, and metric sync (query×page → MetricSnapshot + BrandDailyKpi) |
| `modules/integrations/google-ads/index.ts` | Google Ads account listing, DataSource selection, and campaign + search term sync (→ MetricSnapshot + BrandDailyKpi) |
| `modules/integrations/backfill/full-backfill.ts` | One-time manual backfill — calls all three platform syncs with 90-day lookback. Run via `npx tsx -r dotenv/config modules/integrations/backfill/full-backfill.ts` |
| `modules/integrations/backfill/kpi-backfill.ts` | One-time manual backfill — rebuilds BrandDailyKpi rows from existing MetricSnapshot data (no API calls). Run via `npx tsx -r dotenv/config modules/integrations/backfill/kpi-backfill.ts` |
| `modules/dashboard/actions.ts` | `getDashboardMetrics(brandId, range)` and `getGoogleAdsCampaignTableData(brandId, range)` — aggregates MetricSnapshot rows for dashboard cards and tables. Supports 7/30/90-day ranges |
| `modules/campaign-optimizer/engine.ts` | Pure-logic campaign analysis engine — aggregates Google Ads campaign/search-term/keyword data and produces typed `CampaignOptimizerResult` recommendations |
| `modules/campaign-optimizer/actions.ts` | `getCampaignOptimizerData(brandId, range)` — reads MetricSnapshot rows for Google Ads campaigns/search terms/keywords and feeds them through the engine |
| `modules/campaign-optimizer/context-actions.ts` | CRUD for `CampaignContext` rows — user-editable campaign purpose/target/CPA context that feeds into recommendations |
| `modules/chatbot/context.ts` | `buildBrandAnalyticsContext(brandId, range)` — builds a compact, token-safe summary of GA4/GSC/Ads data for the chatbot system prompt. Pure data retrieval, no OpenAI calls |
| `modules/chatbot/prompt.ts` | `buildChatbotSystemPrompt(brandName, contextText)` — wraps analytics context with grounding rules so the LLM never invents metrics |
| `app/api/chatbot/route.ts` | POST endpoint — receives user messages, injects brand analytics context, proxies to OpenAI (`gpt-4o-mini` by default). `maxDuration: 30` |
| `app/api/debug/search-console/route.ts` | GET debug endpoint — connectivity/token check for Search Console integration |
| `app/(app)/brand-actions.ts` | Server Action for brand switching (cookie-based) |
| `components/placeholder-page.tsx` | Shared shell rendering remaining placeholder feature pages |
| `components/app-sidebar.tsx` | Sidebar UI, driven by `config/navigation.ts` |
| `modules/README.md` | Explains the domain pipeline and module boundaries — read before adding domain logic |
| `AGENTS.md` | Warns that Next.js 16 has breaking changes vs. training data |
| `CLAUDE.md` | Detailed Claude Code working rules (token-saving, large-file handling, "before editing" checklist) |

## 5. Development commands

```bash
npm run dev        # next dev (Turbopack)
npm run db:seed    # tsx prisma/seed.ts
npx prisma generate     # regenerate the Prisma client after schema changes
npx prisma migrate dev  # create/apply a migration (needs running Postgres + DATABASE_URL)

# Backfill scripts (manual, one-time)
npx tsx -r dotenv/config modules/integrations/backfill/full-backfill.ts   # 90-day sync from all Google APIs
npx tsx -r dotenv/config modules/integrations/backfill/kpi-backfill.ts    # rebuild BrandDailyKpi from existing MetricSnapshot
```

## 6. Build, lint, and test commands

```bash
npm run build   # next build — also type-checks
npm run start   # next start
npm run lint    # eslint
```

**There is no test command and no test framework installed** — no
Jest/Vitest/Playwright config, no `*.test.*`/`*.spec.*` files. `build` and
`lint` are the only correctness signals available; treat them as mandatory
after any non-trivial change, and say so explicitly if asked to "verify"
something that would normally need a test suite.

## 7. Database notes

- PostgreSQL via Prisma 7's driver-adapter pattern. Connection string comes
  from `DATABASE_URL` (read by `prisma.config.ts`), **not** `datasource.url`
  in the schema.
- `PrismaClient` must be constructed with `PrismaPg` from
  `@prisma/adapter-pg` — see `lib/prisma.ts` for the canonical pattern.
- Seven migrations exist:
  1. `20260607164407_init_second_mind_schema` — initial schema
  2. `20260608000000_add_brand_scope` — adds `Brand`/`BrandStatus` and
     `brandId` scoping across 8 models (see [DECISIONS.md](./DECISIONS.md))
  3. `20260620085327_add_brand_google_ads_config` — Google Ads config fields
  4. `20260620200000_remove_brand_google_ads_config` — reverted above
  5. `20260620202019_add_brand_daily_kpi` — adds `BrandDailyKpi` model
  6. `20260621_enforce_metric_snapshot_uniqueness` — adds unique constraint on MetricSnapshot
  7. `20260627215932_add_campaign_context` — adds `CampaignContext` model
- 14 models total: `User`, `Account`, `Brand`, `Integration`, `DataSource`,
  `MetricSnapshot`, `BrandDailyKpi`, `Dashboard`, `DashboardWidget`, `Rule`,
  `Insight`, `Report`, `QueryComparison`, `CampaignContext`.
- Model chain: `User → {Account, Brand → {Integration → DataSource → MetricSnapshot,
  BrandDailyKpi, Dashboard → DashboardWidget, Rule → Insight, Report,
  QueryComparison, CampaignContext}}` — `Account` is the NextAuth/Auth.js-shaped
  OAuth-account table (see §8). `BrandDailyKpi` is a pre-aggregated daily
  rollup table (one row per brand/date/source), written by sync but not yet
  read by the dashboard. `CampaignContext` holds user-editable campaign
  purpose/target/CPA context for the campaign optimizer.
- JSON columns (`config`, `metadata`, `sourceData`, `data`, `layout`)
  intentionally hold platform/widget-variable shapes so the relational
  columns stay stable — don't try to "normalize" these into new tables
  without understanding why they're JSON.
- Run `npx prisma generate` after any `schema.prisma` edit; create a
  migration with `npx prisma migrate dev` (interactive — may not work in a
  non-TTY environment; see [DECISIONS.md](./DECISIONS.md) for the manual
  fallback used for the Brand migration).

## 8. Auth notes

**Session/login layer not implemented; Google OAuth connection flow is fully
working.** Current state:
- `app/api/auth/google/start/route.ts` initiates the OAuth flow (requests
  Google Ads, GA4, and Search Console scopes). The callback route handles the
  response, encrypts tokens via `lib/encryption.ts`, and writes/updates
  `Integration` rows with `status: CONNECTED` and encrypted access/refresh
  tokens. Token refresh is implemented in `modules/integrations/oauth-actions.ts`.
- `lib/encryption.ts` provides AES-256-GCM encryption/decryption for OAuth
  tokens at rest. `lib/oauth-state.ts` handles OAuth CSRF state.
- `/connect-google` is a full working page — users can connect Google
  accounts, select GA4 properties / SC sites / Ads accounts, and trigger
  manual syncs.
- `Account` model exists in the schema, deliberately shaped to match the
  standard NextAuth/Auth.js Prisma adapter (its `Session`/`VerificationToken`
  companions are intentionally omitted "until that adapter is adopted").
- `.env.example` lists Google OAuth vars (`GOOGLE_CLIENT_ID`,
  `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`) which are read by the OAuth
  routes. `NEXTAUTH_*` vars remain placeholders for a future session layer.
- `getCurrentUserId()` (used across multiple modules) and
  `getActiveBrandId()` (in `lib/brand.ts`) are still **single-operator
  stand-ins**: they grab the first `User` row / active brand cookie. **Do not
  build real session logic around these — they are placeholders by design**,
  and every module that adds real CRUD will need to replace them consistently.

## 9. Styling and design system notes

See [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) for full detail. Summary:
- Tailwind CSS v4, CSS-first config (`app/globals.css`, no `tailwind.config.js`)
- shadcn/ui on `@base-ui/react` — use `render={<Link .../>}` (+
  `nativeButton={false}` when the target isn't a native `<button>`) instead
  of Radix's `asChild`
- OKLCH-based theme tokens (`--background`, `--primary`, `--sidebar-*`,
  `--chart-*`, a radius scale) plus a dashboard-only "glassmorphism" layer
  (`--glass-*`, `--tint-*`, `--atmosphere-*`) scoped to `.dashboard-shell`

## 10. Architecture rules

These are the rules the codebase has already chosen — follow them rather than
introducing parallel patterns:

1. **Domain logic lives in `/modules`**, one folder per domain area
   (`integrations`, `dashboard`, `rules`, `reports`, `insights`,
   `query-comparison`, `campaign-optimizer`, `chatbot`), each with its own
   `types.ts` and (where relevant) `README.md` and `actions.ts`. Read the
   module's README before adding to it.
2. **Pages render from registries in `/config`**, not hardcoded markup —
   `navigation.ts`, `dashboard.ts`, `integrations.ts`, `rules.ts`,
   `widgets.ts`. New routes/sections/integrations/rules/widgets should be
   *registered*, not hand-assembled in page files.
3. **Server-side data access is plain async functions** in each module's
   `actions.ts` (e.g., `modules/rules/actions.ts`), called from Server
   Components. A first Server Action (`"use server"`) now exists
   (`createInsightsFromTriggeredRulesAction`, wrapped inline in
   `app/(app)/rules/preview/page.tsx`), and a first API layer now exists under
   `app/api/auth/google/**` for Google OAuth — but these are still the
   exception, not the pattern. Keep new data-access code in the
   plain-async-function shape unless the work specifically calls for a Server
   Action or Route Handler.
4. **The `app/(app)/` route group shares one sidebar layout**
   (`app/(app)/layout.tsx` + `components/app-sidebar.tsx`); the marketing
   home page (`app/page.tsx`) sits outside it deliberately.
5. **AI never replaces rules** — it explains/prioritizes what rules already
   flagged. Don't design features where AI detects patterns directly from raw
   data; that inverts the stated architecture.
6. **JSON columns hold variable shapes on purpose** — resist the urge to
   normalize `config`/`metadata`/`sourceData`/`data`/`layout` into relational
   columns; that's an explicit design choice for platform/widget flexibility.
7. **Always import the Prisma client from `lib/prisma.ts`**, never from
   `lib/generated/prisma` directly.

## 11. Claude Code low token rules

(Mirrors `CLAUDE.md` — restated here so any agent sees it without opening a
second file.)

1. Do not scan the entire codebase unless explicitly requested.
2. Before editing, identify the smallest set of files needed.
3. Use search/grep before opening large files.
4. If a file is very large, inspect only the relevant sections.
5. Do not re-read files already inspected in the same session unless necessary.
6. For large features, propose a plan first, then wait for approval.
7. Refactor large files into smaller feature-based components before adding more logic.
8. Preserve existing architecture and avoid unnecessary dependencies.
9. Do not modify unrelated files.
10. After changes, summarize: files changed, reason for change, testing command/result.

Before editing, state: which files need inspection, why, and whether the task
can be done without scanning the whole project (see `CLAUDE.md` → "Before
Editing").

## 12. Current known risks

(See [ROADMAP.md](./ROADMAP.md) §4 and [FEATURES.md](./FEATURES.md) for more.)

- **No tests** — `build`/`lint` are the only safety nets as placeholders turn
  into real logic.
- **No auth/session layer** — `getCurrentUserId()` / `getActiveBrandId()`
  "first row wins" stubs must be swapped consistently across every module;
  easy to miss one.
- **`BrandDailyKpi` is written but not read** — all three sync functions
  write pre-aggregated daily KPI rows, but the dashboard still reads from
  `MetricSnapshot` directly. The KPI table exists as write-only infrastructure.
- **Root `README.md` is unedited `create-next-app` boilerplate** — doesn't
  describe this project; a new reader could be misled before finding `CLAUDE.md`.
- **Placeholder surface area is shrinking** — `/dashboard` (live data),
  `/performance` (platform-specific drill-down), `/connect-google` (full
  OAuth + sync UI), `/rules` (full CRUD), `/insights` (InsightCard UI),
  `/campaign-optimizer` (Google Ads analysis + recommendations), and
  `/chatbot` (AI-powered analytics Q&A) are no longer `<PlaceholderPage>`.
  Remaining placeholders: `/onboarding`, `/reports`, `/query-comparison`,
  `/settings`.
- **`Brand` scoping** — `userId` and `brandId` coexist on 8+ models. Future
  code must pick the correct scope consistently or risk drift between a row's
  `userId` and its `brand.userId`. See [DECISIONS.md](./DECISIONS.md).
- **Sync enforces explicit `lookbackDays`** — all three sync entry points
  throw if `lookbackDays` is not provided. Any new caller must pass it
  explicitly (7, 30, or 90).

## 13. Current development phase

**Live data + AI stage.** The schema is real and migrated (14 models, 7
migrations). Google OAuth is fully working. All three Google platforms
(GA4, Search Console, Google Ads) have complete sync implementations that
write `MetricSnapshot` rows and `BrandDailyKpi` rollups. A daily cron
endpoint exists. The dashboard displays live data from all three platforms
with support for 7/30/90-day date ranges. A first AI integration (chatbot)
is live via the OpenAI SDK.

Feature pages with real (non-placeholder) UI:

- `/dashboard` — live metric cards (GA4, GSC, Ads) with interactive
  customization (show/hide, reorder, rename). Falls back to "no data"
  placeholders per card when no synced data exists for a metric.
- `/performance` — platform-specific drill-down view, reusing the dashboard
  widget system with a subset of sections (Google Ads, GA4, Search Console).
- `/connect-google` — full OAuth connection flow: connect Google account,
  select GA4 properties / SC sites / Ads accounts, trigger manual sync,
  disconnect.
- `/rules` — full CRUD UI (`RulesTable`: create/edit/delete, status toggle)
  consuming `modules/rules/actions.ts`.
- `/insights` — `InsightCard` list UI over mock data.
- `/campaign-optimizer` — Google Ads campaign analysis with recommendations.
  Aggregates campaign/search-term/keyword data from MetricSnapshot, runs
  through a pure-logic engine (`modules/campaign-optimizer/engine.ts`), and
  renders results via dedicated components. User-editable `CampaignContext`
  rows supply campaign purpose/target/CPA context.
- `/chatbot` — AI-powered analytics assistant. Client-side chat UI posts to
  `app/api/chatbot/route.ts`, which injects a brand analytics context
  summary (built by `modules/chatbot/context.ts`) into the OpenAI system
  prompt. Supports 1/7/30/90-day date ranges and shows data availability
  per platform.

The rule evaluation → Insight pipeline exists for Search Console:
`modules/rules/evaluation.ts` feeds
`modules/insights/actions.ts`'s `createInsightsFromTriggeredRulesAction()`,
exercised via a temporary debug page at `/rules/preview`.

Remaining placeholder pages: `/onboarding`, `/reports`,
`/query-comparison`, `/settings`. No test suite exists yet.
See [ROADMAP.md](./ROADMAP.md) for the staged plan.
