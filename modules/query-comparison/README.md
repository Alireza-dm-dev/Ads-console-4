# Query Comparison

Pure comparison logic for paid (Google Ads search terms) vs organic (Search
Console queries) performance — the foundation of the "paid vs organic" tool
described in the roadmap and the `QueryComparison` Prisma model.

`compareSearchTermsAndQueries` is a plain function from two arrays to a
structured result array: no fetching, no Prisma, no React. That makes it easy
to unit test and safe to reuse from a cron job, a server action, or this
module's eventual `/query-comparison` UI — none of which is built here.

## Files

| File | Purpose |
|---|---|
| `types.ts` | Input row shapes, `ComparisonThresholds`, and `QueryComparisonResult` — the output shape mirrors the `QueryComparison` Prisma model |
| `normalize.ts` | `normalizeQueryText` — lowercases, strips common punctuation, and collapses whitespace so `"Email App!"` and `"email  app"` match |
| `compare.ts` | `compareSearchTermsAndQueries` — matches normalized terms/queries, applies the eight business rules, returns one row per search term plus one row per unmatched organic query |
| `index.ts` | Re-exports the above for `@/modules/query-comparison` |

## How matching works

Both sides are run through `normalizeQueryText` and compared for exact
equality on the normalized text (`matchType: "exact"`). A search term with no
normalized match becomes `paid_only`; a query with no normalized match becomes
`organic_only`; everything else starts as `both_paid_and_organic` and may be
reclassified by a stronger opportunity rule. See `classify` in `compare.ts`
for the exact rule precedence (rules 4 → 6 → 8 on matched rows, rule 5 on
paid-only rows, rule 7 on organic-only rows, base classification as fallback).

## Adjusting thresholds

All four thresholds are optional on the third argument — pass a partial
object to override any of them; the rest fall back to
`DEFAULT_COMPARISON_THRESHOLDS`:

```ts
compareSearchTermsAndQueries(searchTerms, gscQueries, {
  spendThreshold: 75,                // default 50
  organicImpressionThreshold: 1000,  // default 500
  highCpcThreshold: 4,               // default 3
  strongOrganicPosition: 2,          // default 3
});
```

## Example

```ts
import { compareSearchTermsAndQueries } from "@/modules/query-comparison";

const searchTerms = [
  { searchTerm: "email app for teams", cost: 45, clicks: 40, impressions: 2000, conversions: 0, ctr: 0.02, cpc: 3.5 },
  { searchTerm: "best email client",   cost: 30, clicks: 12, impressions: 600,  conversions: 3, ctr: 0.02, cpc: 2.5 },
];

const gscQueries = [
  { query: "email app for teams!",      clicks: 80, impressions: 900,  ctr: 0.08, averagePosition: 6.2 },
  { query: "email signature generator", clicks: 50, impressions: 1800, ctr: 0.03, averagePosition: 9.1 },
];

const rows = compareSearchTermsAndQueries(searchTerms, gscQueries);
```

`rows` (abbreviated):

| searchTerm | gscQuery | matchType | opportunityType | priority | recommendedAction |
|---|---|---|---|---|---|
| email app for teams | email app for teams! | exact | `paid_expensive_organic_weak` | high | Check intent mismatch |
| best email client | — | none | `paid_converting_no_organic` | high | Create SEO content or landing page |
| — | email signature generator | none | `organic_high_impression_no_paid` | medium | Add query to campaign test |

- **Row 1** matches because `"email app for teams"` and
  `"email app for teams!"` both normalize to `"email app for teams"`. Its CPC
  ($3.50) is above the default `highCpcThreshold` (3) and the organic position
  (6.2) falls in the 4-15 "weak" band, so rule 6 reclassifies it from
  `both_paid_and_organic` to `paid_expensive_organic_weak`. (Cost stays at $45,
  below the $50 `spendThreshold`, so rule 4's wasted-spend check doesn't
  pre-empt it.)
- **Row 2** has conversions but no matching organic query, so rule 5 applies:
  `paid_converting_no_organic`.
- **Row 3** is an organic query with no paid counterpart and impressions
  (1800) above the default `organicImpressionThreshold` (500), so rule 7
  applies: `organic_high_impression_no_paid`.

Each row also carries a `reason` string spelling out *why* it was classified
that way, e.g. for Row 1: `Paying $3.50 CPC on "email app for teams" while it
ranks only at position 6.2 organically — the keyword may not match page
intent.`

## Next step

Wire this module into the `/query-comparison` page: fetch real rows through
`modules/integrations`, render them with a comparison table (the dashboard
already has a `comparison_table` widget type to draw from), and persist the
results into the `QueryComparison` Prisma table. None of that is built here
by design.
