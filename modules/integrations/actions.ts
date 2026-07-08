/**
 * Read-only data layer for integration connection status — the contract
 * behind the eventual `/connect-google` and `/settings` connection-status UI.
 * Talks to Postgres through the shared `prisma` client; no OAuth, token
 * storage, decryption, or write operations here (those are later roadmap
 * stages — see `modules/integrations/README.md`).
 *
 * These are plain async functions, not Server Actions (`"use server"`):
 * call them from Server Components or Route Handlers, mirroring the shape of
 * `modules/rules/actions.ts`.
 */
import { prisma } from "@/lib/prisma";
import { getActiveBrandId } from "@/lib/brand";
import type { DataSourceSummary, IntegrationConnectionState, PrismaIntegrationPlatform } from "./types";

/**
 * Resolves the active user. There's no auth/session layer yet — the schema
 * models a single-operator MVP and the seed script creates exactly one user
 * — so the first user row stands in for "the current user" until real auth
 * lands. Swap this for a session lookup at that point.
 *
 * Mirrors the placeholder of the same name in `modules/rules/actions.ts`,
 * kept local to this module for now rather than shared.
 */
async function getCurrentUserId(): Promise<string> {
  const user = await prisma.user.findFirstOrThrow();
  return user.id;
}

/**
 * Selects only the safe, non-credential fields off an `Integration` row.
 * Deliberately excludes `encryptedAccessToken` / `encryptedRefreshToken` —
 * never widen this selection to include either.
 */
const connectionStateSelect = {
  id: true,
  platform: true,
  status: true,
  connectedAt: true,
  tokenExpiresAt: true,
  scopes: true,
  lastSyncedAt: true,
} as const;

/** Lists connection status for every integration on the current user's current brand, ordered by platform. */
export async function getIntegrationConnectionStates(): Promise<IntegrationConnectionState[]> {
  const userId = await getCurrentUserId();
  const brandId = await getActiveBrandId(userId);
  return prisma.integration.findMany({
    where: { userId, brandId },
    select: connectionStateSelect,
    orderBy: { platform: "asc" },
  });
}

/**
 * Loads connection status for a single platform, scoped to the current user's
 * current brand. Returns `null` if no integration row exists for it yet
 * (e.g. before the first connection attempt).
 */
export async function getIntegrationConnectionStateByPlatform(
  platform: PrismaIntegrationPlatform,
): Promise<IntegrationConnectionState | null> {
  const userId = await getCurrentUserId();
  const brandId = await getActiveBrandId(userId);
  return prisma.integration.findFirst({
    where: { userId, brandId, platform },
    select: connectionStateSelect,
  });
}

/**
 * Confirms the integration exists and belongs to the current user/brand.
 * Throws if not found — acts as an ownership guard before accessing child rows.
 */
async function requireOwnedIntegration(
  integrationId: string,
  userId: string,
  brandId: string,
): Promise<void> {
  await prisma.integration.findFirstOrThrow({
    where: { id: integrationId, userId, brandId },
    select: { id: true },
  });
}

/**
 * Selects only the safe, non-internal fields off a `DataSource` row.
 * Deliberately omits `brandId` (internal FK the UI never needs to display).
 */
const dataSourceSelect = {
  id: true,
  integrationId: true,
  externalId: true,
  label: true,
  isActive: true,
  metadata: true,
  createdAt: true,
  updatedAt: true,
} as const;

/**
 * Lists active `DataSource` rows connected to a given integration, scoped to
 * the current user's current brand. Each row represents a specific account,
 * property, or site selected within that integration (e.g. a Google Ads
 * customer account, a GA4 property, or a Search Console site URL).
 *
 * Only rows where `isActive` is true are returned. Rows deactivated by
 * `clearOAuthConnection` on disconnect are excluded so the /connect-google
 * page hides stale sources and shows the picker again on reconnect. Inactive
 * rows and their MetricSnapshot children are preserved in the database.
 *
 * Read-only — no OAuth, no token access, no writes.
 */
export async function getDataSourcesForIntegration(
  integrationId: string,
): Promise<DataSourceSummary[]> {
  const userId = await getCurrentUserId();
  const brandId = await getActiveBrandId(userId);
  await requireOwnedIntegration(integrationId, userId, brandId);
  return prisma.dataSource.findMany({
    where: { integrationId, brandId, isActive: true },
    select: dataSourceSelect,
    orderBy: { createdAt: "asc" },
  });
}

// ---------------------------------------------------------------------------
// Platform client config (env-only credentials)
// ---------------------------------------------------------------------------

export type GoogleAdsClientConfig =
  | { ok: true; developerToken: string }
  | { ok: false; error: "missing_developer_token" };

/**
 * Reads Google Ads platform credentials from environment variables.
 * No database, no brand, no per-tenant state — just ENV.
 */
export function getGoogleAdsClientConfig(): GoogleAdsClientConfig {
  const developerToken = process.env.GOOGLE_ADS_DEVELOPER_TOKEN ?? null;
  if (!developerToken) {
    return { ok: false, error: "missing_developer_token" };
  }
  return { ok: true, developerToken };
}
