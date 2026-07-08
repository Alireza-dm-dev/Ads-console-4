// Server-only. Do not import from Client Components.

import { prisma } from "@/lib/prisma";
import { decryptToken, encryptToken } from "@/lib/encryption";
import type { IntegrationPlatform as PrismaIntegrationPlatform } from "@/lib/generated/prisma/client";
import type { IntegrationConnectionState } from "./types";

// ---------------------------------------------------------------------------
// Input types
// ---------------------------------------------------------------------------

/** Raw OAuth token fields from Google's token endpoint, as needed for storage. */
export interface OAuthTokens {
  accessToken: string;
  /** Refresh token — only returned on first authorization or when prompt=consent is used. */
  refreshToken?: string;
  /** Token lifetime in seconds, as returned by Google's token endpoint. */
  expiresIn?: number;
  /** Space-separated scope string from Google's token response. */
  scope?: string;
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

/**
 * Fields returned from every write action.
 * Deliberately excludes encryptedAccessToken / encryptedRefreshToken.
 */
const safeSelect = {
  id: true,
  platform: true,
  status: true,
  connectedAt: true,
  tokenExpiresAt: true,
  scopes: true,
  lastSyncedAt: true,
} as const;

function defaultLabel(platform: PrismaIntegrationPlatform): string {
  const labels: Partial<Record<PrismaIntegrationPlatform, string>> = {
    GOOGLE_ADS: "Google Ads",
    GOOGLE_ANALYTICS_4: "Google Analytics 4",
    GOOGLE_SEARCH_CONSOLE: "Search Console",
  };
  return labels[platform] ?? String(platform);
}

// ---------------------------------------------------------------------------
// Write actions
// ---------------------------------------------------------------------------

/**
 * Encrypts and persists OAuth tokens for a platform integration.
 * Creates an Integration row if none exists; updates it if one does.
 *
 * Google only returns a refresh token on first authorization or when
 * `prompt=consent` is forced. When `tokens.refreshToken` is not provided,
 * the existing `encryptedRefreshToken` value in the database is preserved —
 * it is never overwritten with null unless explicitly clearing the connection
 * via `clearOAuthConnection`.
 *
 * Returns safe connection-state fields only. Token ciphertext and plaintext
 * are never returned.
 */
export async function saveOAuthConnection(params: {
  platform: PrismaIntegrationPlatform;
  userId: string;
  brandId: string;
  tokens: OAuthTokens;
}): Promise<IntegrationConnectionState> {
  const { platform, userId, brandId, tokens } = params;

  const now = new Date();
  const tokenExpiresAt = tokens.expiresIn
    ? new Date(now.getTime() + tokens.expiresIn * 1000)
    : null;
  const scopes = tokens.scope ? tokens.scope.split(" ").filter(Boolean) : [];

  const encryptedAccess = encryptToken(tokens.accessToken);
  // Only encrypt if a refresh token was actually returned.
  const encryptedRefresh = tokens.refreshToken
    ? encryptToken(tokens.refreshToken)
    : undefined;

  return prisma.integration.upsert({
    where: { brandId_platform: { brandId, platform } },
    create: {
      userId,
      brandId,
      platform,
      label: defaultLabel(platform),
      status: "CONNECTED",
      encryptedAccessToken: encryptedAccess,
      encryptedRefreshToken: encryptedRefresh ?? null,
      tokenExpiresAt,
      scopes,
      connectedAt: now,
    },
    update: {
      status: "CONNECTED",
      encryptedAccessToken: encryptedAccess,
      // Spread the refresh token field only when a new one was supplied,
      // so an existing stored value is never accidentally overwritten with null.
      ...(encryptedRefresh !== undefined && {
        encryptedRefreshToken: encryptedRefresh,
      }),
      tokenExpiresAt,
      scopes,
      connectedAt: now,
    },
    select: safeSelect,
  }) as Promise<IntegrationConnectionState>;
}

/**
 * Clears OAuth token fields for a platform integration and sets its status
 * to NOT_CONNECTED. Ownership is enforced via `userId` + `brandId`.
 *
 * Also deactivates all DataSource rows for the integration (`isActive: false`)
 * so the /connect-google page hides stale selected sources and shows the
 * account/property/site picker again on reconnect. DataSource rows and their
 * MetricSnapshot children are preserved — not deleted.
 *
 * Returns the updated connection state, or null if no Integration row
 * exists for this platform on the given brand.
 */
export async function clearOAuthConnection(params: {
  platform: PrismaIntegrationPlatform;
  userId: string;
  brandId: string;
}): Promise<IntegrationConnectionState | null> {
  const { platform, userId, brandId } = params;

  // Find by userId + brandId + platform so only the owner can clear their row.
  const existing = await prisma.integration.findFirst({
    where: { userId, brandId, platform },
    select: { id: true },
  });

  if (!existing) return null;

  const updated = await prisma.integration.update({
    where: { id: existing.id },
    data: {
      status: "NOT_CONNECTED",
      encryptedAccessToken: null,
      encryptedRefreshToken: null,
      tokenExpiresAt: null,
      scopes: [],
    },
    select: safeSelect,
  });

  await prisma.dataSource.updateMany({
    where: { integrationId: existing.id },
    data: { isActive: false },
  });

  return updated as IntegrationConnectionState;
}

// ---------------------------------------------------------------------------
// Token refresh
// ---------------------------------------------------------------------------

/** Proactively refresh when fewer than this many milliseconds remain before expiry. */
const REFRESH_BUFFER_MS = 5 * 60 * 1000; // 5 minutes

export type GetValidAccessTokenError =
  | "not_connected"
  | "missing_access_token"
  | "missing_refresh_token"
  | "invalid_grant"
  | "refresh_failed";

export type GetValidAccessTokenResult =
  | { ok: true; accessToken: string }
  | { ok: false; error: GetValidAccessTokenError };

/**
 * Returns a valid Google access token for the given Integration row, refreshing
 * it automatically when it is expired or within REFRESH_BUFFER_MS of expiry.
 *
 * - If the stored token is still within its valid window it is decrypted and
 *   returned with no network call.
 * - Otherwise the encrypted refresh token is decrypted, exchanged at Google's
 *   token endpoint, and the Integration row is updated with the new encrypted
 *   access token and tokenExpiresAt before the plaintext is returned.
 * - If Google returns a new refresh token it replaces the stored one; otherwise
 *   the existing refresh token is preserved.
 *
 * Server-only: token plaintext is never logged, stored in plaintext, or
 * returned to the client. Call only from Server Components, Server Functions,
 * or Route Handlers.
 */
export async function getValidGoogleAccessToken(
  integrationId: string,
): Promise<GetValidAccessTokenResult> {
  const integration = await prisma.integration.findFirst({
    where: { id: integrationId, status: "CONNECTED" },
    select: {
      id: true,
      platform: true,
      encryptedAccessToken: true,
      encryptedRefreshToken: true,
      tokenExpiresAt: true,
    },
  });

  if (!integration) {
    return { ok: false, error: "not_connected" };
  }

  if (!integration.encryptedAccessToken) {
    return { ok: false, error: "missing_access_token" };
  }

  // If the token is comfortably within its valid window, return it immediately.
  const now = Date.now();
  const expiresAt = integration.tokenExpiresAt?.getTime() ?? 0;
  if (expiresAt - now > REFRESH_BUFFER_MS) {
    try {
      return { ok: true, accessToken: decryptToken(integration.encryptedAccessToken) };
    } catch {
      // Decryption failed (e.g. NEXTAUTH_SECRET was rotated) — fall through to
      // refresh, which will overwrite the stale ciphertext if it succeeds.
    }
  }

  // Token is expired, near expiry, or undecryptable — need to refresh.
  if (!integration.encryptedRefreshToken) {
    return { ok: false, error: "missing_refresh_token" };
  }

  let refreshToken: string;
  try {
    refreshToken = decryptToken(integration.encryptedRefreshToken);
  } catch {
    return { ok: false, error: "missing_refresh_token" };
  }

  const isSearchConsole = integration.platform === "GOOGLE_SEARCH_CONSOLE";
  const clientId = isSearchConsole
    ? (process.env.SEARCH_CONSOLE_GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID)
    : process.env.GOOGLE_CLIENT_ID;
  const clientSecret = isSearchConsole
    ? (process.env.SEARCH_CONSOLE_GOOGLE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET)
    : process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return { ok: false, error: "refresh_failed" };
  }

  let tokenData: Record<string, unknown>;
  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
      }),
    });

    if (!tokenRes.ok) {
      const errBody = await tokenRes.text().catch(() => "(unreadable)");
      console.error(
        "[oauth] token refresh failed — " +
        JSON.stringify({ status: tokenRes.status, integrationId, body: errBody.slice(0, 500) }),
      );
      if (errBody.includes("invalid_grant")) {
        return { ok: false, error: "invalid_grant" };
      }
      if (errBody.includes("unauthorized_client")) {
        return { ok: false, error: "invalid_grant" };
      }
      return { ok: false, error: "refresh_failed" };
    }

    tokenData = (await tokenRes.json()) as Record<string, unknown>;
  } catch (err) {
    console.error(
      "[oauth] token refresh network error — " +
      JSON.stringify({ integrationId, error: err instanceof Error ? err.message : String(err) }),
    );
    return { ok: false, error: "refresh_failed" };
  }

  const newAccessToken =
    typeof tokenData.access_token === "string" ? tokenData.access_token : null;

  if (!newAccessToken) {
    return { ok: false, error: "refresh_failed" };
  }

  const expiresIn =
    typeof tokenData.expires_in === "number" ? tokenData.expires_in : undefined;

  // Google occasionally issues a new refresh token alongside the new access
  // token. Preserve the existing stored refresh token when it doesn't.
  const newRefreshToken =
    typeof tokenData.refresh_token === "string" ? tokenData.refresh_token : undefined;

  const newTokenExpiresAt = expiresIn ? new Date(now + expiresIn * 1000) : null;
  const encryptedNewAccess = encryptToken(newAccessToken);
  const encryptedNewRefresh = newRefreshToken ? encryptToken(newRefreshToken) : undefined;

  await prisma.integration.update({
    where: { id: integrationId },
    data: {
      encryptedAccessToken: encryptedNewAccess,
      ...(encryptedNewRefresh !== undefined && {
        encryptedRefreshToken: encryptedNewRefresh,
      }),
      tokenExpiresAt: newTokenExpiresAt,
    },
  });

  return { ok: true, accessToken: newAccessToken };
}
