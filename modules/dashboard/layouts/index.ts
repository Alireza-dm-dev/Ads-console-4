/**
 * Dashboard layout components — arrangement, not content.
 *
 * `DashboardShell` (page chrome/atmosphere), `DashboardHeader` (title + date
 * range), and `DashboardSection` (grouping/sizing widgets) compose the page;
 * `DateRangeSelector` is the header's interactive control. `DashboardWidgetBoard`
 * owns the show/hide/reorder/rename customization state and `WidgetCustomizeBar`
 * is its per-widget control strip. None of these know what a widget renders —
 * that's `WidgetRenderer`'s job — they only decide where things sit.
 */
export * from "./dashboard-header";
export * from "./dashboard-section";
export * from "./dashboard-shell";
export * from "./dashboard-widget-board";
export * from "./date-range-selector";
export * from "./widget-customize-bar";
