/**
 * Google Ads integration.
 *
 * Implements Google Ads account listing, DataSource selection, and campaign
 * metric sync using the Google Ads REST API v24. Requires a developer token
 * from Google Ads API Center and the `adwords` OAuth scope granted during
 * connection.
 *
 * Requires the Google Ads API to be enabled in Google Cloud Console.
 *
 * Campaign sync (→ MetricSnapshot) is implemented in `syncGoogleAdsMetrics`.
 * Keyword and search term sync are separate later stages.
 */
import { createHash } from "crypto";
import { prisma } from "@/lib/prisma";
import { getActiveBrandId } from "@/lib/brand";
import { getValidGoogleAccessToken } from "../oauth-actions";
import { getGoogleAdsClientConfig, type GoogleAdsClientConfig } from "../actions";
import type { IntegrationModule } from "../types";

/** Google Ads REST API version used for all requests in this module. */
const GOOGLE_ADS_API_VERSION = "v24";

export const googleAdsIntegration: IntegrationModule = {
  id: "google-ads",
  label: "Google Ads",
  description: "Campaign, keyword, and search term performance and spend.",
  isAvailable: false,
};

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

async function getCurrentUserId(): Promise<string> {
  const user = await prisma.user.findFirstOrThrow();
  return user.id;
}

// ---------------------------------------------------------------------------
// Diagnostics (safe for logging — boolean flags only, never values)
// ---------------------------------------------------------------------------

function safeDiagnostics(config: GoogleAdsClientConfig): {
  hasDeveloperToken: boolean;
} {
  return { hasDeveloperToken: config.ok };
}

function safeErrorHint(body: string): string {
  try {
    const parsed = JSON.parse(body) as Record<string, unknown>;
    const err = parsed.error;
    if (typeof err === "object" && err !== null) {
      const e = err as Record<string, unknown>;
      const status = typeof e.status === "string" ? e.status : undefined;
      const message = typeof e.message === "string" ? e.message.slice(0, 200) : undefined;
      return [status, message].filter(Boolean).join(": ") || "(no detail)";
    }
  } catch { /* not JSON */ }
  return "(non-JSON HTML response — request never reached Google Ads API)";
}

function isHtmlErrorResponse(body: string): boolean {
  const trimmed = body.trimStart().slice(0, 100).toLowerCase();
  return trimmed.startsWith("<!doctype") || trimmed.startsWith("<html");
}

// ---------------------------------------------------------------------------
// Account enrichment
// ---------------------------------------------------------------------------

/** Minimal customer metadata returned by the GAQL enrichment query. */
interface CustomerMetadata {
  descriptiveName?: string;
  currencyCode?: string;
  timeZone?: string;
}

/**
 * Fetches descriptive name and locale metadata for one Google Ads customer
 * using a minimal GAQL `FROM customer` query against the GoogleAds search
 * endpoint. Returns an empty object on any failure so callers can fall back
 * to a generic label without interrupting account listing.
 *
 * Never logs or returns the access token, developer token, or any secret.
 */
async function fetchCustomerMetadata(
  customerId: string,
  headers: Record<string, string>,
): Promise<CustomerMetadata> {
  try {
    const response = await fetch(
      `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${customerId}/googleAds:search`,
      {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          query:
            "SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone FROM customer LIMIT 1",
        }),
      },
    );

    if (!response.ok) return {};

    const data = await response.json() as unknown;
    if (typeof data !== "object" || data === null) return {};

    const results = (data as Record<string, unknown>).results;
    if (!Array.isArray(results) || results.length === 0) return {};

    const firstResult = results[0];
    if (typeof firstResult !== "object" || firstResult === null) return {};

    const customer = (firstResult as Record<string, unknown>).customer;
    if (typeof customer !== "object" || customer === null) return {};

    const c = customer as Record<string, unknown>;
    return {
      descriptiveName:
        typeof c.descriptiveName === "string" && c.descriptiveName
          ? c.descriptiveName
          : undefined,
      currencyCode:
        typeof c.currencyCode === "string" && c.currencyCode
          ? c.currencyCode
          : undefined,
      timeZone:
        typeof c.timeZone === "string" && c.timeZone ? c.timeZone : undefined,
    };
  } catch {
    return {};
  }
}

// ---------------------------------------------------------------------------
// Account listing
// ---------------------------------------------------------------------------

/** A Google Ads customer account accessible to the connected Google account. */
export interface GoogleAdsAccount {
  /** Full resource name, e.g. "customers/1234567890". */
  resourceName: string;
  /** Numeric customer ID extracted from the resource name, without dashes. */
  customerId: string;
  /** Display label shown in the picker UI: "{descriptiveName} ({customerId})" or fallback. */
  label: string;
  /** Human-readable account name from the Google Ads API, if enrichment succeeded. */
  descriptiveName?: string;
  /** ISO 4217 currency code, e.g. "USD", if enrichment succeeded. */
  currencyCode?: string;
  /** IANA time zone, e.g. "America/New_York", if enrichment succeeded. */
  timeZone?: string;
}

export type GoogleAdsAccountsError =
  | "not_connected"
  | "missing_access_token"
  | "missing_developer_token"
  | "invalid_grant"
  | "refresh_failed"
  | "google_ads_auth_401"
  | "google_ads_auth_403"
  | "fetch_failed";

export type GoogleAdsAccountsResult =
  | { ok: true; accounts: GoogleAdsAccount[] }
  | { ok: false; error: GoogleAdsAccountsError; hint?: string };

/**
 * Lists all Google Ads customer accounts accessible to the current brand's
 * connected Google account, using `customers:listAccessibleCustomers`.
 *
 * Uses the OAuth access token (per brand) and the ENV developer token.
 * No login-customer-id header is sent.
 *
 * Server-only — call only from Server Components or Server Functions.
 */
export async function listGoogleAdsAccounts(): Promise<GoogleAdsAccountsResult> {
  const userId = await getCurrentUserId();
  const brandId = await getActiveBrandId(userId);

  const creds = getGoogleAdsClientConfig();
  if (!creds.ok) {
    return { ok: false, error: "missing_developer_token" };
  }

  const integration = await prisma.integration.findFirst({
    where: { userId, brandId, platform: "GOOGLE_ADS", status: "CONNECTED" },
    select: { id: true },
  });

  if (!integration) {
    return { ok: false, error: "not_connected" };
  }

  const tokenResult = await getValidGoogleAccessToken(integration.id);
  if (!tokenResult.ok) {
    if (tokenResult.error === "not_connected") return { ok: false, error: "not_connected" };
    if (tokenResult.error === "invalid_grant") return { ok: false, error: "invalid_grant" };
    if (tokenResult.error === "refresh_failed") return { ok: false, error: "refresh_failed" };
    return { ok: false, error: "missing_access_token" };
  }
  const { accessToken } = tokenResult;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    "developer-token": creds.developerToken,
  };

  let response: Response;
  try {
    response = await fetch(
      `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers:listAccessibleCustomers`,
      { headers },
    );
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  if (response.status === 401 || response.status === 403) {
    const body = await response.text().catch(() => "(unreadable)");
    const errorCode = response.status === 401 ? "google_ads_auth_401" : "google_ads_auth_403";
    const hint = safeErrorHint(body);
    console.warn("[google-ads] listAccessibleCustomers rejected", {
      status: response.status,
      hint,
      ...safeDiagnostics(creds),
    });
    return { ok: false, error: errorCode, hint };
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "(unreadable)");
    console.warn("[google-ads] listAccessibleCustomers failed", {
      status: response.status,
      hint: safeErrorHint(body),
    });
    return { ok: false, error: "fetch_failed" };
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  const resourceNames =
    typeof data === "object" &&
    data !== null &&
    Array.isArray((data as Record<string, unknown>).resourceNames)
      ? ((data as Record<string, unknown>).resourceNames as unknown[])
      : [];

  const bare: GoogleAdsAccount[] = [];

  for (const rn of resourceNames) {
    if (typeof rn !== "string") continue;
    const customerId = rn.split("/")[1];
    if (!customerId) continue;
    bare.push({
      resourceName: rn,
      customerId,
      label: `Google Ads account ${customerId}`,
    });
  }

  // Enrich each account with its real descriptive name in parallel.
  // fetchCustomerMetadata never throws — failures silently return {} so the
  // fallback label is used without interrupting the rest of the list.
  const accounts = await Promise.all(
    bare.map(async (account) => {
      const meta = await fetchCustomerMetadata(account.customerId, headers);
      return {
        ...account,
        descriptiveName: meta.descriptiveName,
        currencyCode: meta.currencyCode,
        timeZone: meta.timeZone,
        label: meta.descriptiveName
          ? `${meta.descriptiveName} (${account.customerId})`
          : account.label,
      };
    }),
  );

  return { ok: true, accounts };
}

// ---------------------------------------------------------------------------
// DataSource selection
// ---------------------------------------------------------------------------

export type SelectGoogleAdsDataSourceError = "not_connected" | "invalid_account";

export type SelectGoogleAdsDataSourceResult =
  | { ok: true }
  | { ok: false; error: SelectGoogleAdsDataSourceError };

/**
 * Saves a Google Ads customer account as a DataSource for the current brand's
 * GOOGLE_ADS integration. Upserts on (integrationId, externalId) so
 * re-selecting the same account updates its label and metadata in place rather
 * than creating a duplicate row.
 *
 * Server-only — call from a Server Function.
 */
export async function selectGoogleAdsDataSource(
  account: GoogleAdsAccount,
): Promise<SelectGoogleAdsDataSourceResult> {
  if (!account.customerId || !account.resourceName) {
    return { ok: false, error: "invalid_account" };
  }

  const userId = await getCurrentUserId();
  const brandId = await getActiveBrandId(userId);

  const integration = await prisma.integration.findFirst({
    where: { userId, brandId, platform: "GOOGLE_ADS", status: "CONNECTED" },
    select: { id: true },
  });

  if (!integration) {
    return { ok: false, error: "not_connected" };
  }

  const dsMetadata = {
    customerId: account.customerId,
    resourceName: account.resourceName,
    accountName: account.descriptiveName
      ? `${account.descriptiveName} (${account.customerId})`
      : null,
    descriptiveName: account.descriptiveName ?? null,
    currencyCode: account.currencyCode ?? null,
    timeZone: account.timeZone ?? null,
  };

  await prisma.dataSource.upsert({
    where: {
      integrationId_externalId: {
        integrationId: integration.id,
        externalId: account.customerId,
      },
    },
    create: {
      integrationId: integration.id,
      brandId,
      externalId: account.customerId,
      label: account.label,
      isActive: true,
      metadata: dsMetadata,
    },
    update: {
      label: account.label,
      isActive: true,
      metadata: dsMetadata,
    },
  });

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Diagnostic — identify the exact Google Ads API failure reason
// ---------------------------------------------------------------------------

export interface DiagnosticCheck {
  label: string;
  status: "pass" | "fail" | "skip";
  detail?: string;
}

export interface GoogleAdsDiagnosticResult {
  checks: DiagnosticCheck[];
  selectedCustomerId: string | null;
}

export async function diagnoseGoogleAdsAccess(): Promise<GoogleAdsDiagnosticResult> {
  const checks: DiagnosticCheck[] = [];
  let selectedCustomerId: string | null = null;

  // --- Check 1: env & token presence ---

  const creds = getGoogleAdsClientConfig();
  checks.push({
    label: "Developer token present",
    status: creds.ok ? "pass" : "fail",
    detail: creds.ok ? undefined : "Set GOOGLE_ADS_DEVELOPER_TOKEN in .env",
  });
  if (!creds.ok) return { checks, selectedCustomerId };

  const userId = await getCurrentUserId();
  const brandId = await getActiveBrandId(userId);

  const integration = await prisma.integration.findFirst({
    where: { userId, brandId, platform: "GOOGLE_ADS", status: "CONNECTED" },
    select: { id: true, scopes: true },
  });
  checks.push({
    label: "Google Ads OAuth connected",
    status: integration ? "pass" : "fail",
    detail: integration ? undefined : "Connect Google Ads via OAuth first",
  });
  if (!integration) return { checks, selectedCustomerId };

  const storedScopes = Array.isArray(integration.scopes) ? integration.scopes : [];
  const hasAdwordsScopeStored = storedScopes.some(
    (s) => typeof s === "string" && s.includes("adwords"),
  );
  checks.push({
    label: "Stored OAuth scopes include adwords",
    status: hasAdwordsScopeStored ? "pass" : "fail",
    detail: hasAdwordsScopeStored
      ? undefined
      : `The stored token scopes do not include the adwords scope.\n` +
        `Stored scopes: ${storedScopes.length > 0 ? storedScopes.join(", ") : "(none)"}\n\n` +
        `Disconnect Google Ads on this page, then reconnect.\n` +
        `The new consent screen will request the adwords scope.`,
  });

  const tokenResult = await getValidGoogleAccessToken(integration.id);
  checks.push({
    label: "OAuth access token valid",
    status: tokenResult.ok ? "pass" : "fail",
    detail: tokenResult.ok ? undefined : `Token error: ${tokenResult.error}`,
  });
  if (!tokenResult.ok) return { checks, selectedCustomerId };
  const { accessToken } = tokenResult;

  // Verify actual scopes on the live token via Google's tokeninfo endpoint.
  // This catches cases where the stored scopes field is stale or the token was
  // refreshed without the adwords scope.
  let tokenHasAdwordsScope: boolean | null = null;
  try {
    const tokenInfoRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${accessToken}`,
    );
    if (tokenInfoRes.ok) {
      const tokenInfo = (await tokenInfoRes.json()) as Record<string, unknown>;
      const grantedScopes =
        typeof tokenInfo.scope === "string" ? tokenInfo.scope : "";
      tokenHasAdwordsScope = grantedScopes.includes(
        "https://www.googleapis.com/auth/adwords",
      );
      checks.push({
        label: "Live token includes adwords scope",
        status: tokenHasAdwordsScope ? "pass" : "fail",
        detail: tokenHasAdwordsScope
          ? undefined
          : `The current access token does NOT have the adwords scope.\n` +
            `Granted scopes: ${grantedScopes || "(none)"}\n\n` +
            `The refresh token was created before the adwords scope was added.\n` +
            `Fix: Disconnect Google Ads, then reconnect to get a new refresh\n` +
            `token that includes the adwords scope.`,
      });
      if (!tokenHasAdwordsScope) return { checks, selectedCustomerId };
    }
  } catch {
    checks.push({
      label: "Live token includes adwords scope",
      status: "skip",
      detail: "Could not reach Google tokeninfo endpoint — continuing with other checks.",
    });
  }

  const dataSource = await prisma.dataSource.findFirst({
    where: { integrationId: integration.id, brandId, isActive: true },
    select: { externalId: true, metadata: true },
  });

  selectedCustomerId = dataSource?.externalId ?? null;
  const hasHyphens = selectedCustomerId?.includes("-") ?? false;
  const hasPrefix = selectedCustomerId?.startsWith("customers/") ?? false;
  checks.push({
    label: "Selected Google Ads customer",
    status: dataSource ? "pass" : "fail",
    detail: dataSource
      ? `Customer ID: ${selectedCustomerId}${hasHyphens ? " ⚠ contains hyphens" : ""}${hasPrefix ? " ⚠ contains customers/ prefix" : ""}`
      : "No Google Ads account selected",
  });
  if (!dataSource || !selectedCustomerId) return { checks, selectedCustomerId };

  // --- Check 2: accessible customers ---

  const baseHeaders: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    "developer-token": creds.developerToken,
  };

  let accessibleIds: string[] = [];
  try {
    const res = await fetch(
      `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers:listAccessibleCustomers`,
      { headers: baseHeaders },
    );
    if (res.ok) {
      const data = (await res.json()) as Record<string, unknown>;
      const rns = Array.isArray(data.resourceNames) ? (data.resourceNames as unknown[]) : [];
      accessibleIds = rns
        .filter((rn): rn is string => typeof rn === "string")
        .map((rn) => rn.split("/")[1])
        .filter((id): id is string => !!id);

      const found = accessibleIds.includes(selectedCustomerId);
      checks.push({
        label: "Selected customer in accessible list",
        status: found ? "pass" : "fail",
        detail: found
          ? `Found among ${accessibleIds.length} accessible accounts`
          : `Customer ${selectedCustomerId} NOT in list: [${accessibleIds.join(", ")}]. May need login-customer-id or a different Google account.`,
      });
    } else {
      const errBody = await res.text().catch(() => "(unreadable)");
      const isHtml = isHtmlErrorResponse(errBody);
      const hint = safeErrorHint(errBody);
      checks.push({
        label: "Accessible customers list",
        status: "fail",
        detail: isHtml && res.status === 403
          ? `HTTP 403 — HTML error page (not Google Ads API JSON).\n` +
            `Endpoint: GET customers:listAccessibleCustomers (${GOOGLE_ADS_API_VERSION})\n` +
            (tokenHasAdwordsScope === true
              ? `adwords scope: verified on live token ✓\n\n`
              : `adwords scope: see checks above\n\n`) +
            `The request was blocked before reaching the Google Ads API.\n` +
            (tokenHasAdwordsScope === true
              ? `The adwords scope is present, so check the following:\n` +
                `  1. Google Ads API is enabled in Cloud Console for this project\n` +
                `  2. Developer token has Basic or Standard access (not Test Account only)\n` +
                `  3. The OAuth client ID belongs to the same Cloud project where\n` +
                `     the Google Ads API is enabled\n\n` +
                `If the API is already enabled, the developer token access level\n` +
                `is the most likely cause. Check your token status at:\n` +
                `https://ads.google.com/aw/apicenter`
              : `Likely causes:\n` +
                `  1. OAuth token is missing the adwords scope (reconnect required)\n` +
                `  2. Google Ads API is not enabled in the Cloud project\n` +
                `  3. Developer token access level is insufficient\n\n` +
                `Fix: Disconnect and reconnect Google to get a fresh token.\n` +
                `Verify Google Ads API is enabled in Cloud Console.`)
          : `HTTP ${res.status}: ${hint}`,
      });
    }
  } catch (err) {
    checks.push({
      label: "Accessible customers list",
      status: "fail",
      detail: `Network error: ${err instanceof Error ? err.message : String(err)}`,
    });
  }

  // --- Check 3: minimal GAQL query ---

  const minimalQuery = "SELECT customer.id, customer.descriptive_name FROM customer LIMIT 1";
  const queryHeaders: Record<string, string> = {
    ...baseHeaders,
    "Content-Type": "application/json",
  };

  // 3A: without login-customer-id
  let minimalPassed = false;
  let minimalPassedWith: "none" | "login-customer-id" = "none";
  try {
    const res = await fetch(
      `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${selectedCustomerId}/googleAds:search`,
      { method: "POST", headers: queryHeaders, body: JSON.stringify({ query: minimalQuery }) },
    );
    const reqId = res.headers.get("request-id") ?? "(none)";
    if (res.ok) {
      minimalPassed = true;
      checks.push({
        label: "Minimal customer query (no login-customer-id)",
        status: "pass",
        detail: `request-id: ${reqId}`,
      });
    } else {
      const errBody = await res.text().catch(() => "(unreadable)");
      const isHtml = isHtmlErrorResponse(errBody);
      checks.push({
        label: "Minimal customer query (no login-customer-id)",
        status: "fail",
        detail: isHtml && res.status === 403
          ? `HTTP 403 — HTML error page.\n` +
            `Endpoint: POST customers/${selectedCustomerId}/googleAds:search (${GOOGLE_ADS_API_VERSION})\n` +
            `request-id: ${reqId}\n` +
            `See "Accessible customers list" above for likely causes.`
          : `HTTP ${res.status} | request-id: ${reqId}\n${errBody.slice(0, 1500)}`,
      });
    }
  } catch (err) {
    checks.push({
      label: "Minimal customer query (no login-customer-id)",
      status: "fail",
      detail: `Network error: ${err instanceof Error ? err.message : String(err)}`,
    });
  }

  // 3B: with login-customer-id from env (only if 3A failed and env var is set)
  const envLoginId = process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID?.replace(/\D/g, "") || "";
  if (!minimalPassed && envLoginId) {
    try {
      const res = await fetch(
        `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${selectedCustomerId}/googleAds:search`,
        {
          method: "POST",
          headers: { ...queryHeaders, "login-customer-id": envLoginId },
          body: JSON.stringify({ query: minimalQuery }),
        },
      );
      const reqId = res.headers.get("request-id") ?? "(none)";
      if (res.ok) {
        minimalPassed = true;
        minimalPassedWith = "login-customer-id";
        checks.push({
          label: `Minimal customer query (login-customer-id: ${envLoginId})`,
          status: "pass",
          detail: `request-id: ${reqId}. This account requires login-customer-id for sync to work.`,
        });
      } else {
        const errBody = await res.text().catch(() => "(unreadable)");
        checks.push({
          label: `Minimal customer query (login-customer-id: ${envLoginId})`,
          status: "fail",
          detail: `HTTP ${res.status} | request-id: ${reqId}\n${errBody.slice(0, 1500)}`,
        });
      }
    } catch (err) {
      checks.push({
        label: `Minimal customer query (login-customer-id: ${envLoginId})`,
        status: "fail",
        detail: `Network error: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  } else if (minimalPassed && envLoginId) {
    checks.push({
      label: "Minimal customer query with login-customer-id",
      status: "skip",
      detail: `Skipped — passed without it. GOOGLE_ADS_LOGIN_CUSTOMER_ID=${envLoginId} is not needed for this account.`,
    });
  }

  // --- Check 4: campaign query (only if minimal passed) ---

  if (minimalPassed) {
    const campaignQuery =
      "SELECT campaign.id, campaign.name, campaign.status, segments.date, " +
      "metrics.impressions, metrics.clicks, metrics.cost_micros, " +
      "metrics.conversions, metrics.ctr, metrics.average_cpc " +
      "FROM campaign " +
      "WHERE segments.date DURING LAST_7_DAYS AND campaign.status != 'REMOVED' " +
      "ORDER BY metrics.cost_micros DESC LIMIT 5";

    const syncHeaders: Record<string, string> = { ...queryHeaders };
    if (minimalPassedWith === "login-customer-id" && envLoginId) {
      syncHeaders["login-customer-id"] = envLoginId;
    }

    try {
      const res = await fetch(
        `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${selectedCustomerId}/googleAds:search`,
        { method: "POST", headers: syncHeaders, body: JSON.stringify({ query: campaignQuery }) },
      );
      const reqId = res.headers.get("request-id") ?? "(none)";
      if (res.ok) {
        const data = (await res.json()) as Record<string, unknown>;
        const rows = Array.isArray(data.results) ? data.results.length : 0;
        checks.push({
          label: "Campaign GAQL query",
          status: "pass",
          detail: `${rows} campaign rows returned | request-id: ${reqId}`,
        });
      } else {
        const errBody = await res.text().catch(() => "(unreadable)");
        checks.push({
          label: "Campaign GAQL query",
          status: "fail",
          detail: `HTTP ${res.status} | request-id: ${reqId}\n${errBody.slice(0, 1500)}`,
        });
      }
    } catch (err) {
      checks.push({
        label: "Campaign GAQL query",
        status: "fail",
        detail: `Network error: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  } else {
    checks.push({
      label: "Campaign GAQL query",
      status: "skip",
      detail: "Skipped — minimal customer query failed first",
    });
  }

  return { checks, selectedCustomerId };
}

// ---------------------------------------------------------------------------
// Metric sync (campaigns → MetricSnapshot)
// ---------------------------------------------------------------------------

/** `MetricSnapshot.entityType` for rows written by campaign sync. */
const GOOGLE_ADS_CAMPAIGN_ENTITY_TYPE = "google_ads_campaign";

/** Maximum GAQL rows per single-day campaign sync request. */
const GOOGLE_ADS_CAMPAIGN_ROW_LIMIT = 250;

export type SyncGoogleAdsMetricsError =
  | "not_connected"
  | "no_data_source"
  | "missing_access_token"
  | "missing_developer_token"
  | "invalid_grant"
  | "refresh_failed"
  | "google_ads_auth_401"
  | "google_ads_auth_403"
  | "fetch_failed";

export type SyncGoogleAdsMetricsResult =
  | { ok: true; syncedCount: number }
  | { ok: false; error: SyncGoogleAdsMetricsError };

const ALLOWED_LOOKBACK = new Set([7, 30, 90]);

function getCompleteDaysRange(lookbackDays = 7): { startDate: string; endDate: string } {
  const days = ALLOWED_LOOKBACK.has(lookbackDays) ? lookbackDays : 7;
  const now = new Date();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate() - (days - 1)));
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  return { startDate: fmt(start), endDate: fmt(end) };
}

function eachDayInRange(startDate: string, endDate: string): { startDate: string; endDate: string }[] {
  const days: { startDate: string; endDate: string }[] = [];
  const end = new Date(`${endDate}T00:00:00Z`);
  let cursor = new Date(`${startDate}T00:00:00Z`);
  while (cursor <= end) {
    const d = cursor.toISOString().slice(0, 10);
    days.push({ startDate: d, endDate: d });
    cursor = new Date(cursor.getTime() + 86_400_000);
  }
  return days;
}

/**
 * Coerces a Google Ads REST metric value to a JS number, or null.
 * Integer metrics (clicks, impressions, costMicros, averageCpc) are returned
 * as JSON strings by the REST API; float metrics (ctr, conversions) arrive as
 * numbers. Both forms are handled here.
 */
function parseNumericMetric(value: unknown): number | null {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value !== "") {
    const n = Number(value);
    return isNaN(n) ? null : n;
  }
  return null;
}

/** A single campaign row after narrowing from the raw GAQL REST response. */
interface GoogleAdsCampaignRow {
  campaignId: string;
  campaignName: string;
  campaignStatus: string;
  /** ISO date string `YYYY-MM-DD` as returned by `segments.date`. */
  date: string;
  impressions: number | null;
  clicks: number | null;
  /** Spend in the account's currency, converted from `cost_micros / 1_000_000`. */
  cost: number | null;
  conversions: number | null;
  /** Click-through rate as a decimal fraction (e.g. 0.05 = 5%). */
  ctr: number | null;
  /** Average cost-per-click in the account's currency, converted from `average_cpc / 1_000_000`. */
  cpc: number | null;
}

/** Options for `syncGoogleAdsMetrics`. All fields are optional — bare calls use defaults. */
export interface SyncGoogleAdsOptions {
  lookbackDays?: 7 | 30 | 90;
  brandId?: string;
}

/**
 * Syncs campaign-level Google Ads metrics for every active Google Ads
 * DataSource on a brand, writing/updating MetricSnapshot rows.
 *
 * @param options.lookbackDays Complete UTC days to sync (7, 30, or 90). Default 7.
 *   When > 7, iterates per-day to avoid GAQL LIMIT truncation.
 * @param options.brandId Explicit brand to sync. When omitted, resolves from
 *   the active-brand cookie (normal UI flow). Cron passes this explicitly.
 *
 * Also accepts a plain number for backward compat: `syncGoogleAdsMetrics(30)`.
 *
 * Server-only: decrypts tokens in memory and never returns them.
 */
export async function syncGoogleAdsMetrics(options?: number | SyncGoogleAdsOptions): Promise<SyncGoogleAdsMetricsResult> {
  const opts: SyncGoogleAdsOptions = typeof options === "number" ? { lookbackDays: options as 7 | 30 | 90 } : (options ?? {});
  if (!opts.lookbackDays) {
    throw new Error("[google-ads] lookbackDays must be explicitly provided");
  }
  const lookbackDays = opts.lookbackDays;

  const userId = await getCurrentUserId();
  const brandId = opts.brandId ?? await getActiveBrandId(userId);

  const creds = getGoogleAdsClientConfig();
  if (!creds.ok) {
    return { ok: false, error: "missing_developer_token" };
  }

  const integration = await prisma.integration.findFirst({
    where: { userId, brandId, platform: "GOOGLE_ADS", status: "CONNECTED" },
    select: { id: true },
  });

  if (!integration) return { ok: false, error: "not_connected" };

  const dataSources = await prisma.dataSource.findMany({
    where: { integrationId: integration.id, brandId, isActive: true },
    select: { id: true, externalId: true, metadata: true },
  });

  if (dataSources.length === 0) return { ok: false, error: "no_data_source" };

  const tokenResult = await getValidGoogleAccessToken(integration.id);
  if (!tokenResult.ok) {
    if (tokenResult.error === "not_connected") return { ok: false, error: "not_connected" };
    if (tokenResult.error === "invalid_grant") return { ok: false, error: "invalid_grant" };
    if (tokenResult.error === "refresh_failed") return { ok: false, error: "refresh_failed" };
    return { ok: false, error: "missing_access_token" };
  }
  const { accessToken } = tokenResult;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    "developer-token": creds.developerToken,
    "Content-Type": "application/json",
  };

  const diagnostics = safeDiagnostics(creds);
  const { startDate, endDate } = getCompleteDaysRange(lookbackDays);
  let syncedCount = 0;

  for (const dataSource of dataSources) {
    const meta = dataSource.metadata;

    const currencyCode =
      meta !== null &&
      typeof meta === "object" &&
      !Array.isArray(meta) &&
      typeof (meta as Record<string, unknown>).currencyCode === "string"
        ? ((meta as Record<string, unknown>).currencyCode as string)
        : null;

    const dayRanges = eachDayInRange(startDate, endDate);

    for (const day of dayRanges) {
      const result = await syncCustomerCampaigns({
        customerId: dataSource.externalId,
        currencyCode,
        dataSourceId: dataSource.id,
        brandId,
        startDate: day.startDate,
        endDate: day.endDate,
        headers,
        diagnostics,
      });
      if (!result.ok) return result;
      syncedCount += result.syncedCount;

      const stResult = await syncCustomerSearchTerms({
        customerId: dataSource.externalId,
        currencyCode,
        dataSourceId: dataSource.id,
        brandId,
        startDate: day.startDate,
        endDate: day.endDate,
        headers,
        diagnostics,
      });
      if (!stResult.ok) return stResult;
      syncedCount += stResult.syncedCount;
    }
  }

  await prisma.integration.update({
    where: { id: integration.id },
    data: { lastSyncedAt: new Date() },
  });

  return { ok: true, syncedCount };
}

/**
 * Runs the campaign GAQL query for one customer and upserts the returned rows
 * as MetricSnapshot rows. Called once per active DataSource.
 */
async function syncCustomerCampaigns(params: {
  customerId: string;
  currencyCode: string | null;
  dataSourceId: string;
  brandId: string;
  startDate: string;
  endDate: string;
  headers: Record<string, string>;
  diagnostics: { hasDeveloperToken: boolean };
}): Promise<SyncGoogleAdsMetricsResult> {
  const { customerId, currencyCode, dataSourceId, brandId, startDate, endDate, headers, diagnostics } = params;

  const query =
    "SELECT campaign.id, campaign.name, campaign.status, segments.date, " +
    "metrics.impressions, metrics.clicks, metrics.cost_micros, " +
    "metrics.conversions, metrics.ctr, metrics.average_cpc " +
    "FROM campaign " +
    `WHERE segments.date BETWEEN '${startDate}' AND '${endDate}' ` +
    "AND campaign.status != 'REMOVED' " +
    "ORDER BY metrics.cost_micros DESC " +
    `LIMIT ${GOOGLE_ADS_CAMPAIGN_ROW_LIMIT}`;

  let response: Response;
  try {
    response = await fetch(
      `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${customerId}/googleAds:search`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ query }),
      },
    );
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  if (response.status === 401 || response.status === 403) {
    const errBody = await response.text().catch(() => "(unreadable)");
    const errorCode = response.status === 401 ? "google_ads_auth_401" : "google_ads_auth_403";
    const loginHeader = headers["login-customer-id"] ?? "(not sent)";
    console.error("[google-ads] campaign sync rejected", {
      query: "FROM campaign",
      status: response.status,
      customerId,
      loginCustomerId: loginHeader,
      hint: safeErrorHint(errBody),
      errorBody: errBody.slice(0, 1000),
      ...diagnostics,
    });
    return { ok: false, error: errorCode };
  }

  if (!response.ok) {
    const errBody = await response.text().catch(() => "(unreadable)");
    console.warn("[google-ads] campaign sync failed", {
      status: response.status,
      customerId,
      hint: safeErrorHint(errBody),
      errorBody: errBody.slice(0, 1000),
    });
    return { ok: false, error: "fetch_failed" };
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  const rows = parseGoogleAdsCampaignRows(data);

  for (const row of rows) {
    await upsertCampaignSnapshot({ dataSourceId, brandId, customerId, currencyCode, row });
  }

  // Aggregate per date for BrandDailyKpi
  const dailyTotals = new Map<string, { clicks: number; impressions: number; cost: number; conversions: number }>();
  for (const row of rows) {
    const existing = dailyTotals.get(row.date);
    if (existing) {
      existing.clicks += row.clicks ?? 0;
      existing.impressions += row.impressions ?? 0;
      existing.cost += row.cost ?? 0;
      existing.conversions += row.conversions ?? 0;
    } else {
      dailyTotals.set(row.date, {
        clicks: row.clicks ?? 0,
        impressions: row.impressions ?? 0,
        cost: row.cost ?? 0,
        conversions: row.conversions ?? 0,
      });
    }
  }

  for (const [dateStr, totals] of dailyTotals) {
    try {
      const kpiDate = new Date(`${dateStr}T00:00:00.000Z`);
      await prisma.brandDailyKpi.upsert({
        where: {
          brandId_date_source: { brandId, date: kpiDate, source: "google_ads" },
        },
        create: {
          brandId,
          date: kpiDate,
          source: "google_ads",
          clicks: totals.clicks,
          impressions: totals.impressions,
          cost: totals.cost,
          conversions: Math.round(totals.conversions),
        },
        update: {
          clicks: totals.clicks,
          impressions: totals.impressions,
          cost: totals.cost,
          conversions: Math.round(totals.conversions),
        },
      });
    } catch (err) {
      console.warn("[google-ads] KPI write failed (non-blocking)", err);
    }
  }

  return { ok: true, syncedCount: rows.length };
}

/**
 * Validates and narrows the raw GAQL REST response into typed campaign rows,
 * silently dropping any entry that is missing required fields.
 */
function parseGoogleAdsCampaignRows(data: unknown): GoogleAdsCampaignRow[] {
  if (typeof data !== "object" || data === null) return [];

  const results = (data as Record<string, unknown>).results;
  if (!Array.isArray(results)) return [];

  const rows: GoogleAdsCampaignRow[] = [];

  for (const entry of results) {
    if (typeof entry !== "object" || entry === null) continue;
    const item = entry as Record<string, unknown>;

    const campaign = item.campaign;
    if (typeof campaign !== "object" || campaign === null) continue;
    const c = campaign as Record<string, unknown>;
    const campaignId = typeof c.id === "string" ? c.id : null;
    const campaignName = typeof c.name === "string" ? c.name : null;
    if (!campaignId || !campaignName) continue;
    const campaignStatus = typeof c.status === "string" ? c.status : "";

    const segments = item.segments;
    if (typeof segments !== "object" || segments === null) continue;
    const date = (segments as Record<string, unknown>).date;
    // segments.date is already YYYY-MM-DD from the REST API — no conversion needed
    if (typeof date !== "string" || date.length !== 10) continue;

    const metrics = item.metrics;
    if (typeof metrics !== "object" || metrics === null) continue;
    const m = metrics as Record<string, unknown>;

    const impressionsRaw = parseNumericMetric(m.impressions);
    const clicksRaw = parseNumericMetric(m.clicks);
    const costMicrosRaw = parseNumericMetric(m.costMicros);
    const averageCpcRaw = parseNumericMetric(m.averageCpc);

    rows.push({
      campaignId,
      campaignName,
      campaignStatus,
      date,
      impressions: impressionsRaw !== null ? Math.round(impressionsRaw) : null,
      clicks: clicksRaw !== null ? Math.round(clicksRaw) : null,
      cost: costMicrosRaw !== null ? costMicrosRaw / 1_000_000 : null,
      conversions: parseNumericMetric(m.conversions),
      ctr: parseNumericMetric(m.ctr),
      cpc: averageCpcRaw !== null ? averageCpcRaw / 1_000_000 : null,
    });
  }

  return rows;
}

/**
 * Writes or updates one MetricSnapshot row for a campaign/date combination.
 * Uses atomic upsert on the (dataSourceId, date, entityType, entityId) unique
 * constraint.
 */
async function upsertCampaignSnapshot(params: {
  dataSourceId: string;
  brandId: string;
  customerId: string;
  currencyCode: string | null;
  row: GoogleAdsCampaignRow;
}): Promise<void> {
  const { dataSourceId, brandId, customerId, currencyCode, row } = params;
  const date = new Date(`${row.date}T00:00:00.000Z`);

  const data = {
    entityName: row.campaignName,
    impressions: row.impressions,
    clicks: row.clicks,
    cost: row.cost,
    conversions: row.conversions,
    ctr: row.ctr,
    cpc: row.cpc,
    cpa: null as number | null,
    metadata: {
      campaignId: row.campaignId,
      campaignName: row.campaignName,
      campaignStatus: row.campaignStatus,
      currencyCode,
      customerId,
    },
  };

  await prisma.metricSnapshot.upsert({
    where: {
      dataSourceId_date_entityType_entityId: {
        dataSourceId,
        date,
        entityType: GOOGLE_ADS_CAMPAIGN_ENTITY_TYPE,
        entityId: row.campaignId,
      },
    },
    create: {
      dataSourceId,
      brandId,
      date,
      entityType: GOOGLE_ADS_CAMPAIGN_ENTITY_TYPE,
      entityId: row.campaignId,
      ...data,
    },
    update: data,
  });
}

// ---------------------------------------------------------------------------
// Metric sync (search terms → MetricSnapshot)
// ---------------------------------------------------------------------------

/** `MetricSnapshot.entityType` for rows written by search term sync. */
const GOOGLE_ADS_SEARCH_TERM_ENTITY_TYPE = "google_ads_search_term";

/** Maximum GAQL rows per search term sync request. */
const GOOGLE_ADS_SEARCH_TERM_ROW_LIMIT = 250;

/** Stable entityId: SHA-256 of `searchTerm|campaignId|adGroupId`. */
function searchTermEntityId(searchTerm: string, campaignId: string, adGroupId: string): string {
  return createHash("sha256").update(`${searchTerm}|${campaignId}|${adGroupId}`).digest("hex");
}

/** A single search term row after narrowing from the raw GAQL REST response. */
interface GoogleAdsSearchTermRow {
  searchTerm: string;
  status: string;
  campaignId: string;
  campaignName: string;
  adGroupId: string;
  adGroupName: string;
  date: string;
  impressions: number | null;
  clicks: number | null;
  cost: number | null;
  conversions: number | null;
  ctr: number | null;
  cpc: number | null;
}

/**
 * Validates and narrows the raw GAQL REST response into typed search term rows,
 * silently dropping any entry that is missing required fields.
 */
function parseGoogleAdsSearchTermRows(data: unknown): GoogleAdsSearchTermRow[] {
  if (typeof data !== "object" || data === null) return [];

  const results = (data as Record<string, unknown>).results;
  if (!Array.isArray(results)) return [];

  const rows: GoogleAdsSearchTermRow[] = [];

  for (const entry of results) {
    if (typeof entry !== "object" || entry === null) continue;
    const item = entry as Record<string, unknown>;

    // search_term_view — camelCase in REST JSON
    const stv = item.searchTermView;
    if (typeof stv !== "object" || stv === null) continue;
    const stvObj = stv as Record<string, unknown>;
    const searchTerm = typeof stvObj.searchTerm === "string" ? stvObj.searchTerm : null;
    if (!searchTerm) continue;
    const status = typeof stvObj.status === "string" ? stvObj.status : "";

    // campaign
    const campaign = item.campaign;
    if (typeof campaign !== "object" || campaign === null) continue;
    const c = campaign as Record<string, unknown>;
    const campaignId = typeof c.id === "string" ? c.id : null;
    const campaignName = typeof c.name === "string" ? c.name : null;
    if (!campaignId || !campaignName) continue;

    // ad_group
    const adGroup = item.adGroup;
    if (typeof adGroup !== "object" || adGroup === null) continue;
    const ag = adGroup as Record<string, unknown>;
    const adGroupId = typeof ag.id === "string" ? ag.id : null;
    const adGroupName = typeof ag.name === "string" ? ag.name : "";
    if (!adGroupId) continue;

    // segments
    const segments = item.segments;
    if (typeof segments !== "object" || segments === null) continue;
    const date = (segments as Record<string, unknown>).date;
    if (typeof date !== "string" || date.length !== 10) continue;

    // metrics
    const metrics = item.metrics;
    if (typeof metrics !== "object" || metrics === null) continue;
    const m = metrics as Record<string, unknown>;

    const impressionsRaw = parseNumericMetric(m.impressions);
    const clicksRaw = parseNumericMetric(m.clicks);
    const costMicrosRaw = parseNumericMetric(m.costMicros);
    const averageCpcRaw = parseNumericMetric(m.averageCpc);

    rows.push({
      searchTerm,
      status,
      campaignId,
      campaignName,
      adGroupId,
      adGroupName,
      date,
      impressions: impressionsRaw !== null ? Math.round(impressionsRaw) : null,
      clicks: clicksRaw !== null ? Math.round(clicksRaw) : null,
      cost: costMicrosRaw !== null ? costMicrosRaw / 1_000_000 : null,
      conversions: parseNumericMetric(m.conversions),
      ctr: parseNumericMetric(m.ctr),
      cpc: averageCpcRaw !== null ? averageCpcRaw / 1_000_000 : null,
    });
  }

  return rows;
}

/**
 * Runs the search_term_view GAQL query for one customer and upserts the
 * returned rows as MetricSnapshot rows. Called once per active DataSource.
 */
async function syncCustomerSearchTerms(params: {
  customerId: string;
  currencyCode: string | null;
  dataSourceId: string;
  brandId: string;
  startDate: string;
  endDate: string;
  headers: Record<string, string>;
  diagnostics: { hasDeveloperToken: boolean };
}): Promise<SyncGoogleAdsMetricsResult> {
  const { customerId, currencyCode, dataSourceId, brandId, startDate, endDate, headers, diagnostics } = params;

  const query =
    "SELECT " +
    "search_term_view.search_term, search_term_view.status, " +
    "campaign.id, campaign.name, " +
    "ad_group.id, ad_group.name, " +
    "segments.date, " +
    "metrics.impressions, metrics.clicks, metrics.cost_micros, " +
    "metrics.conversions, metrics.ctr, metrics.average_cpc " +
    "FROM search_term_view " +
    `WHERE segments.date BETWEEN '${startDate}' AND '${endDate}' ` +
    "ORDER BY metrics.cost_micros DESC " +
    `LIMIT ${GOOGLE_ADS_SEARCH_TERM_ROW_LIMIT}`;

  let response: Response;
  try {
    response = await fetch(
      `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${customerId}/googleAds:search`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ query }),
      },
    );
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  if (response.status === 401 || response.status === 403) {
    const errBody = await response.text().catch(() => "(unreadable)");
    const errorCode = response.status === 401 ? "google_ads_auth_401" : "google_ads_auth_403";
    const loginHeader = headers["login-customer-id"] ?? "(not sent)";
    console.error("[google-ads] search term sync rejected", {
      query: "FROM search_term_view",
      status: response.status,
      customerId,
      loginCustomerId: loginHeader,
      hint: safeErrorHint(errBody),
      errorBody: errBody.slice(0, 1000),
      ...diagnostics,
    });
    return { ok: false, error: errorCode };
  }

  if (!response.ok) {
    const errBody = await response.text().catch(() => "(unreadable)");
    console.warn("[google-ads] search term sync failed", {
      status: response.status,
      customerId,
      hint: safeErrorHint(errBody),
    });
    return { ok: false, error: "fetch_failed" };
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  const rows = parseGoogleAdsSearchTermRows(data);

  for (const row of rows) {
    await upsertSearchTermSnapshot({ dataSourceId, brandId, customerId, currencyCode, row });
  }

  return { ok: true, syncedCount: rows.length };
}

/**
 * Writes or updates one MetricSnapshot row for a search term/date combination.
 * entityId is a SHA-256 hash of `searchTerm|campaignId|adGroupId`. Uses atomic
 * upsert on the (dataSourceId, date, entityType, entityId) unique constraint.
 */
async function upsertSearchTermSnapshot(params: {
  dataSourceId: string;
  brandId: string;
  customerId: string;
  currencyCode: string | null;
  row: GoogleAdsSearchTermRow;
}): Promise<void> {
  const { dataSourceId, brandId, customerId, currencyCode, row } = params;
  const date = new Date(`${row.date}T00:00:00.000Z`);
  const entityId = searchTermEntityId(row.searchTerm, row.campaignId, row.adGroupId);

  const data = {
    entityName: row.searchTerm,
    impressions: row.impressions,
    clicks: row.clicks,
    cost: row.cost,
    conversions: row.conversions,
    ctr: row.ctr,
    cpc: row.cpc,
    cpa: null as number | null,
    metadata: {
      searchTerm: row.searchTerm,
      status: row.status,
      campaignId: row.campaignId,
      campaignName: row.campaignName,
      adGroupId: row.adGroupId,
      adGroupName: row.adGroupName,
      currencyCode,
      customerId,
    },
  };

  await prisma.metricSnapshot.upsert({
    where: {
      dataSourceId_date_entityType_entityId: {
        dataSourceId,
        date,
        entityType: GOOGLE_ADS_SEARCH_TERM_ENTITY_TYPE,
        entityId,
      },
    },
    create: {
      dataSourceId,
      brandId,
      date,
      entityType: GOOGLE_ADS_SEARCH_TERM_ENTITY_TYPE,
      entityId,
      ...data,
    },
    update: data,
  });
}
