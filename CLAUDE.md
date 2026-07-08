# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Claude Code Working Rules

### Token Saving Rules

When working on this project:

1. Do not scan the entire codebase unless explicitly requested.
2. Before editing, identify the smallest set of files needed.
3. Use search/grep before opening large files.
4. If a file is very large, inspect only the relevant sections.
5. Do not re-read files already inspected in the same session unless necessary.
6. For large features, propose a plan first, then wait for approval.
7. Refactor large files into smaller feature-based components before adding more logic.
8. Preserve existing architecture and avoid unnecessary dependencies.
9. Do not modify unrelated files.
10. After changes, summarize:
   - files changed
   - reason for change
   - testing command/result

### Large File Handling

If a requested change touches a large page or component:

1. First identify the exact functions, components, routes, or API handlers involved.
2. Avoid loading the full file unless required.
3. Prefer small, targeted edits.
4. If the same large file is edited repeatedly, recommend splitting it into smaller files before continuing.
5. When refactoring, preserve current behaviour and UI unless the task specifically asks for changes.

### Before Editing

Before making code changes, briefly state:

1. Which files need to be inspected.
2. Why those files are needed.
3. Whether the task can be completed without scanning the whole project.


## Commands

```bash
npm run dev      # start dev server (Turbopack)
npm run build    # production build (also type-checks)
npm run lint     # run ESLint
npx prisma generate     # regenerate the Prisma client after schema changes
npx prisma migrate dev  # create/apply a migration (needs a running Postgres + DATABASE_URL)
```

## What this project is

Digital Marketing Second Mind MVP — a digital marketing analytics assistant
that connects to Google Ads, GA4, and Google Search Console, and turns that
data into a customizable dashboard, editable insight rules, AI-explained
insights, and a paid-vs-organic query comparison tool.

**Guiding principle**: data and rules are the foundation; AI only explains,
summarizes, and prioritizes what the rules already detected — never the
other way around.

## Architecture

- **Stack**: Next.js 16 (App Router, Turbopack) + TypeScript, Tailwind CSS v4,
  shadcn/ui (Base UI under the hood — components use a `render` prop, not
  `asChild`; see `components/ui/button.tsx`), Recharts, Prisma + PostgreSQL
  (Prisma 7 — requires a driver adapter; see `lib/prisma.ts`).
- **Routing**: internal pages live in the `app/(app)/` route group, which
  shares one sidebar layout (`app/(app)/layout.tsx` + `components/app-sidebar.tsx`).
  The marketing/intro home page (`app/page.tsx`) sits outside that group with
  no sidebar.
- **Domain logic**: lives in `/modules`, organized by domain area
  (`integrations`, `dashboard`, `rules`, `reports`, `insights`), each with
  its own `README.md` and `types.ts`. See `modules/README.md` for the full
  map and the reasoning behind the module boundaries.
- **Config/registries**: `/config` holds the navigation list and the
  integration/dashboard/widget/rule registries that pages render from,
  rather than hardcoding sections.
- **Database**: `prisma/schema.prisma` currently has a single placeholder
  model (`AppMeta`) — the real schema (User, Integration, DataSource,
  MetricSnapshot, Dashboard, DashboardWidget, Rule, Insight, Report,
  QueryComparison) is designed in the next stage.

## Current status

9 of 11 feature pages are implemented: `/dashboard`, `/performance`,
`/connect-google`, `/rules`, `/insights`, `/reports`, `/campaign-optimizer`,
`/chatbot`, `/settings`. Two are still placeholders rendered through the
shared `<PlaceholderPage>` component (`components/placeholder-page.tsx`):
`/onboarding` and `/query-comparison`.

- **Integrations**: Google OAuth is implemented (`app/api/auth/google/`),
  with working integration modules for Google Ads, GA4, and Search Console
  (`modules/integrations/{google-ads,ga4,search-console}`), plus a daily
  cron sync (`app/api/cron/`).
- **AI**: the chatbot is live (`app/api/chatbot/`, OpenAI-backed). The
  AI insight-explanation layer — which should summarize/prioritize what
  the rules engine already detected, per the guiding principle above — is
  not built yet.
- **Known gap**: `BrandDailyKpi` is written by the sync jobs but not yet
  read anywhere — `modules/dashboard/actions.ts` still aggregates
  `MetricSnapshot` directly for the dashboard.

## Gotchas

- **Prisma 7 driver adapters**: `datasource.url` in `schema.prisma` is no
  longer supported — the connection string is read from `prisma.config.ts`
  / `DATABASE_URL`, and `PrismaClient` must be constructed with an adapter
  (`@prisma/adapter-pg`'s `PrismaPg`). Always import the client via
  `lib/prisma.ts`, not directly from `lib/generated/prisma`.
- **Base UI render prop**: shadcn here is built on `@base-ui/react`, not
  Radix. To render a component as a different element (e.g. a `Button` as a
  `Link`), use `render={<Link href="..." />}` and, if the target isn't a
  native `<button>`, also pass `nativeButton={false}` — otherwise Base UI
  logs an accessibility warning in the browser console.
