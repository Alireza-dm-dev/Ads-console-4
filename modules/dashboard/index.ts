/**
 * Dashboard module entry point.
 *
 * Re-exports shared types and the widget registry that drives the
 * mock-dashboard stage. `mock-data.ts` is intentionally not re-exported here
 * — widgets import the specific shapes they render directly, keeping this
 * entry point focused on the architecture (types + registry), not the data.
 */
export * from "./types";
export * from "./widget-config";
