/**
 * Widget registry — re-export.
 *
 * The actual catalog lives in `modules/dashboard/widget-config.ts` (close to
 * the types and mock data it composes). It's re-exported here so pages can
 * import registries from `@/config`, matching the convention described in
 * the root `CLAUDE.md` ("/config holds ... the integration/dashboard/widget/
 * rule registries that pages render from").
 */
export { dashboardWidgetRegistry as widgetRegistry } from "@/modules/dashboard/widget-config";
