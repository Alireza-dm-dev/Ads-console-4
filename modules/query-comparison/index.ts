/**
 * Query-comparison module entry point.
 *
 * Re-exports the shared types, the normalization helper, and the pure
 * comparison function so consumers (the eventual `/query-comparison` page,
 * a cron job, etc.) can import everything from `@/modules/query-comparison`.
 */
export * from "./types";
export { normalizeQueryText } from "./normalize";
export { compareSearchTermsAndQueries, DEFAULT_COMPARISON_THRESHOLDS } from "./compare";
