/**
 * Shared types for the dashboard module.
 *
 * `DashboardWidgetConfig` is the shape that drives the widget-based
 * dashboard: each entry pairs "what to render" (type + mockDataKey) with
 * "where to render it" (section + order + visible + size). The fields are
 * deliberately a close match for the `Dashboard` / `DashboardWidget` Prisma
 * tables so that swapping the static registry in `widget-config.ts` for a
 * database query later is a drop-in change, not a redesign.
 */

/** The sections the dashboard groups widgets into, top to bottom. */
export type WidgetSection =
  | "first-glance"
  | "ai-insights"
  | "google-ads-health"
  | "ga4-performance"
  | "search-console-opportunities"
  | "paid-vs-organic";

/** How a widget is rendered — switched on by `WidgetRenderer`. */
export type WidgetType =
  | "metric_card"
  | "insight_card"
  | "table"
  | "comparison_table"
  | "chart_placeholder"
  | "section_header";

/** Grid footprint hint consumed by the section layout. */
export type WidgetSize = "sm" | "md" | "lg" | "full";

/** Data source/platform a widget's content is attributed to. */
export type WidgetSource = "Google Ads" | "GA4" | "Search Console" | "AI";

export interface DashboardWidgetConfig {
  id: string;
  title: string;
  description: string;
  type: WidgetType;
  source?: WidgetSource;
  section: WidgetSection;
  order: number;
  visible: boolean;
  size: WidgetSize;
  /** Free-form per-widget rendering options, e.g. a table's column set. */
  config?: Record<string, unknown>;
  /** Key into `mock-data.ts` that resolves this widget's content. */
  mockDataKey?: string;
}

/**
 * A user's per-widget customization, layered on top of a registry entry at
 * render time — the same `visible` / `order` / `title` fields a real
 * `DashboardWidget` row would carry, kept separately so the static registry
 * stays the "default layout" and a user's edits stay easy to reset or (later)
 * persist to the database as just those three columns.
 */
export interface WidgetOverride {
  visible?: boolean;
  order?: number;
  title?: string;
}

/** Keyed by `DashboardWidgetConfig.id`. */
export type WidgetOverrides = Record<string, WidgetOverride>;

/** Options surfaced by the (placeholder) dashboard date range control. */
export type DateRangeOption = "yesterday" | "last_7_days" | "last_30_days" | "last_90_days" | "custom";

export interface DateRangeChoice {
  value: DateRangeOption;
  label: string;
}

// ---------------------------------------------------------------------------
// Custom date range and comparison types
// ---------------------------------------------------------------------------

/** ISO date string — always YYYY-MM-DD. */
export type ISODateString = string;

/** An explicit date boundary pair; a single day is represented as start === end. */
export interface CustomDateRange {
  /** Inclusive start date in YYYY-MM-DD format. */
  start: ISODateString;
  /** Inclusive end date in YYYY-MM-DD format. */
  end: ISODateString;
}

/** How the comparison period is derived. */
export type ComparisonPreset = "previous_period" | "previous_year" | "custom" | "none";

/** The comparison selection: a named preset, or an explicit custom range when preset is "custom". */
export interface DashboardComparisonRange {
  preset: ComparisonPreset;
  /** Populated only when preset is "custom". */
  customRange?: CustomDateRange;
}

/**
 * Full date selection state owned by DashboardHeader.
 *
 * `selectedRange` drives the segmented control. `customRange` is set only
 * when `selectedRange === "custom"` and the user has confirmed a date range in
 * the calendar picker (not yet built). `comparison` carries the comparison
 * period, defaulting to "previous_period".
 */
export interface DashboardDateState {
  selectedRange: DateRangeOption;
  /** Set only when selectedRange is "custom" and the user has picked dates. */
  customRange?: CustomDateRange;
  comparison: DashboardComparisonRange;
}
