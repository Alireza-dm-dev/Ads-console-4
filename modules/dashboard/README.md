# Dashboard module

Owns the widget-based dashboard architecture described in the roadmap: the
dashboard is assembled from configuration, not hardcoded sections.

- `widgets/` — individual widget definitions (what data each card shows and
  how it renders)
- `layouts/` — how widgets are arranged on the page, and per-user layout
  customization (show/hide, reorder, date range)
- `metrics/` — shared metric formatting and calculation helpers (e.g. CTR,
  cost per conversion) used across widgets

## Why this shape

Keeping widget *definitions*, *layout*, and *metric math* in separate folders
means a new widget can be added by registering it in `widgets/` without
touching layout code, and layout changes (drag-to-reorder, show/hide) don't
need to know what each widget renders.

## Status

Foundation stage only — currently rendered with mock data and a static
registry. Database-backed widgets and layouts (per the `Dashboard` /
`DashboardWidget` tables) come in a later stage.
