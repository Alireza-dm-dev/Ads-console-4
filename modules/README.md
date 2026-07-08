# Modules

This is the heart of the app's domain logic, kept separate from routing
(`/app`) and generic UI (`/components`). Each top-level folder is a
self-contained domain area with its own README and types:

| Module | Purpose |
|---|---|
| `integrations/` | Connects to external platforms (Google Ads, GA4, Search Console, and future ones) and normalizes their data |
| `dashboard/` | Widget-based dashboard: definitions, layouts, metric helpers |
| `rules/` | Editable "if this, then flag that" logic — the foundation of insights |
| `reports/` | Daily/weekly/client report generation |
| `insights/` | Turns rule output into structured findings, with AI used only to explain — never to detect |

## Guiding principle

Per the roadmap: "Data comes from Google tools -> rules detect important
patterns -> AI explains what matters -> dashboard shows what needs attention
-> marketer decides what to do." Modules are ordered so that data and rules
always come before AI in the pipeline — `integrations` and `rules` are the
foundation; `insights` (including `ai-analysis`) sits on top of them, not
the other way around.

## Status

All modules are placeholders at this foundation stage — each exports types
and lightweight descriptors so the registries in `/config` and the
placeholder pages in `/app` have something real to render against. Real
logic is added module-by-module in the stages that follow, per the roadmap's
build order.
