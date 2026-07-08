/**
 * Widget render components — the catalog of "how" each `WidgetType` renders.
 *
 * Pairs with the registry in `widget-config.ts` (the "what" and "where").
 * `WidgetRenderer` is the only piece that needs to know the full mapping
 * from type to component; everything else just renders a `DashboardWidgetConfig`.
 */
export * from "./empty-state";
export * from "./ga4-table-widget";
export * from "./health-table-widget";
export * from "./insight-card";
export * from "./metric-card";
export * from "./opportunity-table-widget";
export * from "./query-comparison-preview";
export * from "./source-badge";
export * from "./trend-indicator";
export * from "./widget-renderer";
