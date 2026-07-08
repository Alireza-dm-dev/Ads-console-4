# Insights module

Turns rule output and detected patterns into structured findings — and is
the *only* place AI is involved, strictly as an explainer/summarizer, never
as the foundation (see the project's key principle in the roadmap: "Data
comes from Google tools -> rules detect important patterns -> AI explains
what matters -> dashboard shows what needs attention -> marketer decides").

- `ai-analysis/` — sends already-summarized structured findings to the AI
  provider and returns title, explanation, severity, recommended action
- `trend-detection/` — identifies changes over time (what changed, what
  improved, what's declining)
- `opportunity-detection/` — identifies SEO/paid opportunities (e.g. organic
  queries that could support paid campaigns, paid terms that should become
  SEO topics)

## Important constraint carried over from the roadmap

"Do not send too much raw data to AI. Summarize data first." Anything built
in `ai-analysis/` must consume *summaries* produced by rules/trend/opportunity
detection — never raw MetricSnapshot rows.

## Status

Foundation stage only — no insight generation exists yet. Built after the
rules system and at least one data integration are working.
