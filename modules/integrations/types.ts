/**
 * Shared types for the integrations module.
 *
 * Every connected platform (Google Ads, GA4, Search Console, and future
 * platforms like Meta Ads or LinkedIn Ads) implements the same
 * `IntegrationModule` shape so the rest of the app — dashboard, rules,
 * insights — can treat them interchangeably.
 *
 * These are placeholder descriptors for the foundation stage. Real fetch
 * functions, auth handling, and data normalization land in later stages.
 */
import type {
  IntegrationPlatform as PrismaIntegrationPlatform,
  IntegrationStatus as PrismaIntegrationStatus,
  Prisma,
} from "@/lib/generated/prisma/client";

export type { PrismaIntegrationPlatform };

export type IntegrationId = "google-ads" | "ga4" | "search-console";

export type IntegrationStatus = "not_connected" | "connected" | "error";

export interface IntegrationModule {
  id: IntegrationId;
  label: string;
  description: string;
  /** Whether this integration is implemented enough to be used. */
  isAvailable: boolean;
}

export interface ConnectionState {
  integrationId: IntegrationId;
  status: IntegrationStatus;
  /** Human readable label for the selected account/property/site, if any. */
  selectedDataSourceLabel?: string;
}

/**
 * Database-backed connection status for an `Integration` row — the contract
 * for `modules/integrations/actions.ts`.
 *
 * `ConnectionState`/`IntegrationStatus` above predate the finalized Prisma
 * schema and use UI-facing string unions for the placeholder registry
 * descriptors. This type is defined directly against the Prisma model and its
 * generated `IntegrationPlatform`/`IntegrationStatus` enums — the source of
 * truth from here on. Note `IntegrationId` (kebab-case, e.g. `"google-ads"`)
 * doesn't map 1:1 onto `IntegrationPlatform` (e.g. `"GOOGLE_ANALYTICS_4"`,
 * plus platforms like `META_ADS` that have no registry entry yet) —
 * reconciling them is a good follow-up once a real connection-status UI
 * replaces the placeholder registry.
 *
 * Deliberately omits `encryptedAccessToken` / `encryptedRefreshToken` —
 * this contract must never surface raw or encrypted credentials.
 */
export interface IntegrationConnectionState {
  id: string;
  platform: PrismaIntegrationPlatform;
  status: PrismaIntegrationStatus;
  connectedAt: Date | null;
  tokenExpiresAt: Date | null;
  scopes: string[];
  lastSyncedAt: Date | null;
}

/**
 * Safe subset of a `DataSource` row — the shape returned by
 * `getDataSourcesForIntegration()`. Deliberately omits `brandId` (an internal
 * key the UI never needs to display) and all credential-adjacent fields.
 */
export interface DataSourceSummary {
  id: string;
  integrationId: string;
  externalId: string;
  label: string;
  isActive: boolean;
  metadata: Prisma.JsonValue | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Maps each kebab-case `IntegrationId` to the matching Prisma `IntegrationPlatform` enum value. */
export const PLATFORM_ID_MAP: Record<IntegrationId, PrismaIntegrationPlatform> = {
  "google-ads": "GOOGLE_ADS",
  "ga4": "GOOGLE_ANALYTICS_4",
  "search-console": "GOOGLE_SEARCH_CONSOLE",
};

/** Reverse of `PLATFORM_ID_MAP` — returns the `IntegrationId` for a given platform, or `null` if the platform has no registry entry. */
export function platformToIntegrationId(
  platform: PrismaIntegrationPlatform,
): IntegrationId | null {
  const entry = (Object.entries(PLATFORM_ID_MAP) as [IntegrationId, PrismaIntegrationPlatform][]).find(
    ([, p]) => p === platform,
  );
  return entry ? entry[0] : null;
}
