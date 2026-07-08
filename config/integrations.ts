/**
 * Integration registry.
 *
 * Central list of platforms the app knows about. The `/connect-google` and
 * `/settings` pages render from this list rather than hardcoding platform
 * cards — adding a future platform (Meta Ads, LinkedIn Ads, GBP, Ahrefs,
 * Semrush, Smartlead, CRM, call tracking) means adding an entry here and
 * implementing its module under `modules/integrations/`.
 */
import {
  googleAdsIntegration,
  ga4Integration,
  searchConsoleIntegration,
  type IntegrationModule,
} from "@/modules/integrations";

export const integrationRegistry: IntegrationModule[] = [
  googleAdsIntegration,
  ga4Integration,
  searchConsoleIntegration,
];
