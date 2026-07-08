# Decisions

Technical choices that are visible in the codebase today, why (where the
reason is stated or strongly implied), and the questions those choices leave
open. This is a record of *what was chosen*, not a design proposal — update it
as new decisions get made or old ones get revisited.

## 1. Technical decisions visible in the project

- **Next.js 16 (App Router) + Turbopack**, with an explicit warning
  (`AGENTS.md`) that "this is NOT the Next.js you know" — APIs/conventions
  may differ from training data, and `node_modules/next/dist/docs/` is the
  source of truth.
- **Tailwind CSS v4, CSS-first configuration** — theme declared in
  `app/globals.css` via `@theme inline` + `@import "tailwindcss"`, no
  `tailwind.config.js`.
- **shadcn/ui built on `@base-ui/react`, not Radix** — `components.json`
  pins `style: "base-nova"`. This changes the composition pattern: components
  take a `render` prop (e.g. `render={<Link href="..." />}`, plus
  `nativeButton={false}` for non-button targets) instead of Radix's `asChild`.
- **Prisma 7 with a driver-adapter requirement** — `datasource.url` is no
  longer used; the connection string comes from `DATABASE_URL` via
  `prisma.config.ts`, and `PrismaClient` is constructed with `PrismaPg` from
  `@prisma/adapter-pg` (`lib/prisma.ts`). A dedicated singleton wrapper
  enforces "always import from `lib/prisma.ts`, never `lib/generated/prisma`
  directly."
- **Module-based domain architecture** (`/modules/{integrations, dashboard,
  rules, reports, insights, query-comparison}`) — each domain owns its types,
  README, and (where built) actions/validation/components, explicitly
  separated from `/app` (routing) and `/components` (generic UI). Stated
  directly in `modules/README.md` and `CLAUDE.md`.
- **Registry-driven configuration** (`/config/*`) — pages render from
  registries (`navigation.ts`, `dashboard.ts`, `integrations.ts`, `rules.ts`,
  `widgets.ts`) rather than hardcoding markup, so adding a route/section/
  integration/rule/widget is "register an entry," not "edit a page."
- **Plain async functions in `actions.ts` instead of API routes or Server
  Actions** — `modules/rules/actions.ts` exports CRUD as importable async
  functions for Server Components, with a documented option to wrap them in
  Server Actions or Route Handlers later. No `app/api/` exists.
- **JSON "flex columns"** (`config`, `metadata`, `sourceData`, `data`,
  `layout` across `Integration`, `DataSource`, `MetricSnapshot`, `Insight`,
  `Report`, `DashboardWidget`) — used deliberately to absorb
  platform-specific / widget-specific shape variability without bloating the
  relational schema with nullable per-platform columns.
- **`Account` model added without `Session`/`VerificationToken`** —
  shaped to match the standard NextAuth/Auth.js Prisma adapter, but its
  usual companions are deliberately omitted until that adapter is actually
  adopted, to avoid modeling speculative tables.
- **`getCurrentUserId()` / `getCurrentBrandId()` stand-in resolvers** —
  return the first `User`/`Brand` row rather than reading a session, with
  doc comments marking them explicitly as placeholders for a future
  session lookup. A deliberate "ship the data layer before auth exists"
  sequencing choice.
- **Brand/multi-client scoping added additively** (`Brand` + `BrandStatus`
  + `brandId` threaded through 8 models *alongside* existing `userId`
  fields, migration `20260608000000_add_brand_scope`) — chosen over
  replacing `userId` outright, to avoid breaking existing single-operator
  code paths while laying groundwork for multi-brand support.
- **Dashboard-only "glassmorphism" visual layer** (`--glass-*`, `--tint-*`,
  `--atmosphere-*` tokens) scoped to `.dashboard-shell`, layered additively
  on top of the app-wide neutral OKLCH theme rather than replacing it —
  keeps the rest of the app visually neutral while giving the
  most-developed page a distinct "command deck" identity.
- **"AI explains, rules detect" as an architectural constraint** — repeated
  verbatim across `CLAUDE.md`, `modules/README.md`, and module-level docs:
  *data and rules are the foundation; AI only explains, summarizes, and
  prioritizes what the rules already detected — never the other way around.*
  This is treated as a design constraint, not just a feature description —
  it shapes where `modules/insights/ai-analysis` sits in the pipeline
  relative to `opportunity-detection`/`trend-detection`.
- **Dashboard widget customization kept session-only (in-memory) for now**
  — `WidgetOverrides` (`visible`/`order`/`title`) deliberately mirrors the
  `DashboardWidget` table's columns, so the persistence step later is a
  "swap the state source," not a redesign.

## 2. Reasons if obvious

Most of the above are accompanied by explicit rationale in code comments,
READMEs, or `CLAUDE.md` — summarized here so the "why" travels with the "what":

- **Driver adapters / `lib/prisma.ts` singleton**: Prisma 7 *requires* an
  adapter — this isn't a style choice, it's a version constraint. Centralizing
  it in one file means the rest of the app never has to know about
  `PrismaPg`/`@prisma/adapter-pg` directly.
- **`render` prop over `asChild`**: a direct consequence of choosing
  `@base-ui/react` as the shadcn primitive layer instead of Radix — the two
  libraries solve "render as a different element" differently, and using the
  Radix pattern here would silently fail or warn.
- **JSON flex-columns instead of per-platform tables**: stated rationale is
  that Google Ads / GA4 / Search Console (and future platforms like Meta Ads)
  return structurally different metrics and entities; normalizing them up
  front would mean constant schema churn as platforms are added. The relational
  skeleton (ids, dates, foreign keys, enums) stays stable; the variable part
  stays in JSON.
- **Additive `brandId` over replacing `userId`**: explicitly chosen (per
  Task C's scope) to avoid breaking the working single-operator code paths
  (including the freshly-built dashboard and rules CRUD) while still unlocking
  multi-brand modeling — a "widen, don't replace" migration strategy.
  `getCurrentBrandId()` was added as a same-shaped stub alongside
  `getCurrentUserId()` for consistency, anticipating that both will be
  replaced by real session logic together.
- **Stub resolvers instead of building auth first**: the schema and CRUD
  layers needed *something* to scope queries by while auth doesn't exist yet;
  "first row wins" is the simplest possible stand-in that keeps the rest of
  the codebase honest about *where* user/brand context is needed (so the
  eventual auth wiring is a find-and-replace, not an architecture change).
- **Session-only dashboard customization**: building the interaction layer
  first — and shaping its state to mirror the eventual DB columns — means the
  UI/UX could be iterated on without needing a working persistence layer or
  auth context yet; persistence becomes a backend-only follow-up.
- **Glassmorphism scoped to `.dashboard-shell` only**: keeps the visual
  experiment contained to the page that needed a distinctive "analytics
  command center" feel, without forcing every placeholder page to either
  adopt or fight the new tokens.

## 3. Open questions

Carried forward from [ROADMAP.md](./ROADMAP.md) and [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md),
plus a few that surfaced while writing this doc set:

- **Is there a real external roadmap?** `CLAUDE.md` and module READMEs
  reference "the roadmap" as if one exists; none was found in the repo.
  TODO: confirm whether [ROADMAP.md](./ROADMAP.md)'s inferred ordering matches
  an actual staged plan kept elsewhere, and reconcile if not.
- **When/how does the API layer get introduced?** No `app/api/` exists yet;
  OAuth callbacks and webhooks will need one. TODO: decide Route Handlers vs.
  Server Actions vs. both, before the integrations phase begins.
- **Which auth provider/strategy?** The `Account` model anticipates
  NextAuth/Auth.js, but no `Session`/`VerificationToken` models exist and no
  provider has been chosen in code. TODO: confirm NextAuth.js is in fact the
  intended path (vs. something else) before building `Session` tables around it.
- **Should `userId` eventually be dropped from brand-scoped models**, once
  brands are reliably the primary scope, or is dual-scoping (`userId` *and*
  `brandId`) a permanent design? Nothing in the code states an end-state.
- **When does the brand switcher get built**, and how does brand-switching
  interact with the not-yet-built session/auth layer? (Switching brands
  presumably needs to update whatever resolves "current brand" — currently
  `getCurrentBrandId()`.)
- **Does the glassmorphism visual language extend beyond the dashboard**, or
  stay dashboard-exclusive? The tokens are explicitly scoped to
  `.dashboard-shell` and documented as "additive only," which reads as
  intentional containment — but no statement confirms whether other
  feature pages (once built) should adopt it, get their own treatment, or
  stay neutral.
- **Is a formal type scale, spacing scale, or broader chromatic palette
  planned**, or is the current "neutral palette + ad hoc Tailwind utilities"
  approach the long-term intent? (See [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) §5.)
- **What's the testing strategy going to be**, given no framework exists yet
  and the placeholder→real-feature conversion is about to accelerate? Vitest,
  Playwright, something else? Unstated anywhere in the repo.
