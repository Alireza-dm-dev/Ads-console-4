# Design System

What's actually in the codebase today — not an aspirational spec. Update this
file as the visual language solidifies; mark anything inferred-but-unconfirmed
with TODO rather than letting it calcify into "documented fact".

## 1. Existing styling approach

- **Tailwind CSS v4**, CSS-first configuration — theme tokens are declared in
  `app/globals.css` via `@theme inline { ... }` and CSS custom properties,
  imported with `@import "tailwindcss"`. **There is no `tailwind.config.js`.**
- **shadcn/ui on `@base-ui/react`** (not Radix UI) — `components.json` sets
  `style: "base-nova"`, `baseColor: "neutral"`, `iconLibrary: "lucide"`,
  `cssVariables: true`. Component primitives live in `components/ui/`.
  - **Pattern note**: to render a shadcn component as a different element
    (e.g. a `Button` as a `Link`), use `render={<Link href="..." />}` and,
    if the target isn't a native `<button>`, also pass `nativeButton={false}`
    — this is the `@base-ui/react` equivalent of Radix's `asChild`, and using
    `asChild` here would be wrong/non-functional.
- Additional imports: `tw-animate-css` (animation utilities) and
  `shadcn/tailwind.css` (the shadcn base stylesheet).
- Class composition uses `class-variance-authority` (variants),
  `clsx` + `tailwind-merge` (via the `cn()` helper in `lib/utils.ts` — the
  canonical way to merge conditional classes; matches shadcn convention).
- Dark mode: `@custom-variant dark (&:is(.dark *))` — dark styles activate
  when a `.dark` ancestor class is present (not OS-preference-only).

## 2. Existing colours

Two layers of color tokens exist:

### App-wide theme (OKLCH color space, `:root` / `.dark` in `app/globals.css`)

| Token | Light (`:root`) | Dark (`.dark`) |
|---|---|---|
| `--background` | `oklch(1 0 0)` (white) | `oklch(0.145 0 0)` (near-black) |
| `--foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` |
| `--primary` | `oklch(0.205 0 0)` | `oklch(0.922 0 0)` |
| `--card` / `--popover` | `oklch(1 0 0)` | `oklch(0.205 0 0)` |
| `--secondary` / `--muted` / `--accent` | `oklch(0.97 0 0)` | `oklch(0.269 0 0)` |
| `--destructive` | `oklch(0.577 0.245 27.325)` (red) | `oklch(0.704 0.191 22.216)` |
| `--border` / `--input` | `oklch(0.922 0 0)` | `oklch(1 0 0 / 10%)` / `oklch(1 0 0 / 15%)` |
| `--ring` | `oklch(0.708 0 0)` | `oklch(0.556 0 0)` |
| `--chart-1`…`--chart-5` | grayscale ramp `0.87` → `0.269` | same as light |
| `--sidebar*` | mirrors the neutral palette, slightly offset | same |
| `--radius` | `0.625rem` (base for the `--radius-sm…4xl` scale) | — |

This is essentially a **neutral/grayscale palette** (near-zero chroma in most
tokens) — consistent with `components.json`'s `baseColor: "neutral"`. The
only chromatic token at the app-wide level is `--destructive` (red).

### Dashboard-only "glassmorphism" layer — *"Night Ops Command Deck"*

Scoped to `.dashboard-shell` (which also applies `.dark`, so Card/Badge/Button
read correctly with no per-component overrides — these tokens are **additive
only**, they don't replace `:root`/`.dark`):

| Token | Value | Purpose |
|---|---|---|
| `--glass-surface` | `oklch(1 0 0 / 5%)` | translucent panel fill |
| `--glass-surface-strong` | `oklch(1 0 0 / 9%)` | hover/active panel fill |
| `--glass-border` | `oklch(1 0 0 / 12%)` | panel borders |
| `--glass-highlight` | `oklch(1 0 0 / 18%)` | inset highlight rings |
| `--glass-shadow` | `oklch(0.1 0.03 265 / 45%)` | soft drop shadows |
| `--atmosphere-glow-1…4` | cyan / violet / emerald / amber, low alpha | background radial glows behind panels |
| `--tint-google-ads` | `oklch(0.78 0.15 230)` (cyan) | per-platform accent (badges, icons, glows) |
| `--tint-ga4` | `oklch(0.74 0.18 305)` (violet) | per-platform accent |
| `--tint-search-console` | `oklch(0.78 0.16 165)` (emerald/teal) | per-platform accent |
| `--tint-ai` | `oklch(0.8 0.15 70)` (amber) | AI-related accents |

Reference these via Tailwind arbitrary values, e.g. `bg-[var(--glass-surface)]`,
`text-[var(--tint-google-ads)]`, `border-[var(--glass-border)]` — exactly as
the comment block above the token definitions in `app/globals.css` instructs.
**Use the matching tint consistently per data source** (Google Ads = cyan,
GA4 = violet, Search Console = emerald, AI = amber) so platforms stay visually
identifiable across `SourceBadge`, icons, and accent glows — see
`modules/dashboard/widgets/source-badge.tsx` for the canonical mapping.

## 3. Existing typography

- **Geist Sans** and **Geist Mono** (via `next/font/google`), loaded in
  `app/layout.tsx` and exposed as CSS variables `--font-geist-sans` /
  `--font-geist-mono`.
- `@theme inline` maps `--font-sans: var(--font-sans)`,
  `--font-mono: var(--font-geist-mono)`, and `--font-heading: var(--font-sans)`.
- No explicit type-scale (heading sizes, line-heights, weights) is documented
  beyond what Tailwind's defaults + shadcn component styles provide —
  observed usage favors Tailwind utility classes directly on elements (e.g.
  `text-2xl font-semibold tracking-tight` for page titles in
  `placeholder-page.tsx`, `text-xs tracking-wide uppercase` for table headers).

TODO: if a formal type scale (heading levels, body sizes, weights) is ever
defined, document it here — currently it's ad hoc per-component Tailwind
utilities.

## 4. Component style rules

Patterns observed consistently enough to treat as conventions:

- **Glass panel recipe** (dashboard only): rounded corners (`rounded-2xl`/
  `rounded-3xl`), `border border-[var(--glass-border)]`,
  `bg-[var(--glass-surface)]` (or `-strong` for emphasis/hover),
  `shadow-[0_24px_60px_-24px_var(--glass-shadow)]`, `backdrop-blur-xl`. See
  `dashboard-section.tsx`, `dashboard-header.tsx`,
  `query-comparison-preview.tsx` for canonical examples.
- **Pill/chip pattern**: `rounded-full`, glass border + surface, used for
  source badges, date-range selectors, and "restore hidden widget" chips.
- **Empty/placeholder states**: dashed border (`border-dashed`), glass
  surface, centered content, generous padding — see
  `modules/dashboard/widgets/empty-state.tsx` and `MissingMockData`.
- **Icons**: always `lucide-react`, sized with Tailwind (`size-4`, `size-6`,
  etc.), frequently paired with a label (the dashboard module's "trend
  colors" comment explicitly says trends are "always paired with an icon and
  text label, never color alone" — an accessibility-minded rule worth
  extending to other modules).
- **Grid sizing convention** (`modules/dashboard/layouts/dashboard-section.tsx`):
  a fixed map from widget `size` (`sm`/`md`/`lg`/`full`) to responsive
  `col-span-*` classes on a 12-column grid — `sm` packs 4/row, `md` 3/row,
  `lg` 2/row, `full` spans everything. Reuse this map (or its pattern) for
  any new grid-based layout rather than inventing ad hoc spans.
- **Client/server boundary**: layout/interactive components that own state
  are explicitly marked `"use client"` (e.g. `DashboardWidgetBoard`,
  `WidgetCustomizeBar`, `DashboardSection`); purely presentational pieces stay
  server components by default.

## 5. TODO items if design system is unclear

- TODO: confirm whether the "glassmorphism / Night Ops Command Deck" language
  is meant to extend beyond the dashboard to other feature pages once they're
  built, or stay dashboard-exclusive (current code scopes it tightly to
  `.dashboard-shell` and frames it as "additive only").
- TODO: define a formal typography scale if/when one is wanted — none exists
  beyond Geist Sans/Mono + ad hoc Tailwind utilities.
- TODO: decide whether the neutral/grayscale app-wide palette should gain
  chromatic brand colors beyond `--destructive`, or stay intentionally neutral
  with color reserved for the dashboard's per-source tints.
- TODO: document any spacing/elevation scale conventions once enough
  non-dashboard pages exist to compare against — too little non-placeholder
  surface area exists today to generalize confidently.
- TODO: capture accessibility conventions explicitly (the "never color alone"
  trend-indicator rule is a good start — are there others, e.g. contrast
  minimums for the translucent glass surfaces over varying backgrounds?).
