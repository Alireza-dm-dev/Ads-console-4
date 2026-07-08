/**
 * Integrations module entry point.
 *
 * Re-exports each platform's descriptor and the shared types so consumers
 * (e.g. the integration registry in `config/integrations.ts`) can import
 * from one place: `@/modules/integrations`.
 */
export * from "./types";
export { googleAdsIntegration } from "./google-ads";
export { ga4Integration } from "./ga4";
export { searchConsoleIntegration } from "./search-console";
export {
  getIntegrationConnectionStates,
  getIntegrationConnectionStateByPlatform,
} from "./actions";
