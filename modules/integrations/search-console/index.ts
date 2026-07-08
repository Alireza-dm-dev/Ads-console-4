/**
 * Google Search Console integration.
 *
 * Implements verified-site listing, DataSource selection, and manual metric
 * sync (Search Analytics → MetricSnapshot) using the encrypted access token
 * stored on the brand's GOOGLE_SEARCH_CONSOLE Integration row. Token refresh
 * is not implemented yet — sync fails with "unauthorized" once the access
 * token expires until that lands.
 */
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getActiveBrandId } from "@/lib/brand";
import { getValidGoogleAccessToken } from "../oauth-actions";
import type { IntegrationModule } from "../types";

export const searchConsoleIntegration: IntegrationModule = {
  id: "search-console",
  label: "Search Console",
  description: "Organic query and page performance from Google Search.",
  isAvailable: false,
};

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

/**
 * Resolves the active user. There's no auth/session layer yet — mirrors the
 * placeholder of the same name in modules/integrations/actions.ts.
 */
async function getCurrentUserId(): Promise<string> {
  const user = await prisma.user.findFirstOrThrow();
  return user.id;
}

// ---------------------------------------------------------------------------
// Site listing
// ---------------------------------------------------------------------------

/** A verified Search Console site available to the connected Google account. */
export interface SearchConsoleSite {
  siteUrl: string;
  permissionLevel: string;
}

export type SearchConsoleSitesError =
  | "not_connected"
  | "missing_access_token"
  | "missing_scope"
  | "invalid_grant"
  | "api_not_enabled"
  | "unauthorized"
  | "fetch_failed";

export interface SearchConsoleDiagnostic {
  endpoint: string;
  status: number;
  contentType: string;
  isHtml: boolean;
  bodyPreview: string;
  storedHasScScope: boolean;
  liveHasScScope: boolean | null;
  tokenRefreshOk: boolean;
}

export type SearchConsoleSitesResult =
  | { ok: true; sites: SearchConsoleSite[] }
  | { ok: false; error: SearchConsoleSitesError; diagnostic?: SearchConsoleDiagnostic };

/**
 * Lists the verified Search Console sites for the current brand's connected
 * Google account, using the encrypted access token stored on its
 * GOOGLE_SEARCH_CONSOLE Integration row.
 *
 * Server-only: decrypts the access token in memory to call the Search
 * Console API and never returns it. Call only from Server Components or
 * Server Functions.
 */
export async function listSearchConsoleSites(): Promise<SearchConsoleSitesResult> {
  const userId = await getCurrentUserId();
  const brandId = await getActiveBrandId(userId);

  const integration = await prisma.integration.findFirst({
    where: { userId, brandId, platform: "GOOGLE_SEARCH_CONSOLE", status: "CONNECTED" },
    select: { id: true, scopes: true },
  });

  if (!integration) {
    return { ok: false, error: "not_connected" };
  }

  const storedHasScScope = integration.scopes.some(
    (s) => s.includes("webmasters") || s.includes("search-console"),
  );
  if (!storedHasScScope) {
    return { ok: false, error: "missing_scope" };
  }

  const tokenResult = await getValidGoogleAccessToken(integration.id);
  if (!tokenResult.ok) {
    if (tokenResult.error === "not_connected") return { ok: false, error: "not_connected" };
    if (tokenResult.error === "invalid_grant") return { ok: false, error: "invalid_grant" };
    if (tokenResult.error === "refresh_failed") return { ok: false, error: "unauthorized" };
    return { ok: false, error: "missing_access_token" };
  }
  const { accessToken } = tokenResult;

  // Live scope check via Google tokeninfo — never log the token itself.
  let liveHasScScope: boolean | null = null;
  try {
    const tokenInfoRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${accessToken}`,
    );
    if (tokenInfoRes.ok) {
      const info = (await tokenInfoRes.json()) as Record<string, unknown>;
      const liveScope = typeof info.scope === "string" ? info.scope : "";
      liveHasScScope = liveScope.includes("webmasters");
    }
  } catch {
    // non-blocking — continue with the API call even if tokeninfo fails
  }

  if (liveHasScScope === false) {
    console.warn(
      "[search-console] live token missing SC scope — stored scopes: " +
      JSON.stringify(integration.scopes),
    );
    return { ok: false, error: "missing_scope" };
  }

  const SC_ENDPOINT = "https://www.googleapis.com/webmasters/v3/sites";

  let response: Response;
  try {
    response = await fetch(SC_ENDPOINT, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    });
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  if (!response.ok) {
    const errBody = await response.text().catch(() => "(unreadable)");
    const lower = errBody.toLowerCase();
    const contentType = response.headers.get("content-type") ?? "";
    const isHtml = lower.includes("<!doctype html") || lower.includes("<html");

    const diagnostic: SearchConsoleDiagnostic = {
      endpoint: "GET /webmasters/v3/sites",
      status: response.status,
      contentType,
      isHtml,
      bodyPreview: errBody.slice(0, 1500),
      storedHasScScope,
      liveHasScScope,
      tokenRefreshOk: true,
    };

    console.warn(
      "[search-console] site listing failed — " +
      JSON.stringify({
        status: diagnostic.status,
        contentType: diagnostic.contentType,
        isHtml: diagnostic.isHtml,
        bodyPreview: diagnostic.bodyPreview.slice(0, 300),
        storedHasScScope: diagnostic.storedHasScScope,
        liveHasScScope: diagnostic.liveHasScScope,
      }),
    );

    // Classify based on authenticated response content only
    if (
      lower.includes("has not been used in project") ||
      lower.includes("service_disabled") ||
      lower.includes("accessnotconfigured") ||
      lower.includes("access not configured")
    ) {
      return { ok: false, error: "api_not_enabled", diagnostic };
    }
    if (lower.includes("insufficient") && (lower.includes("scope") || lower.includes("permission"))) {
      return { ok: false, error: "missing_scope", diagnostic };
    }
    if (response.status === 401 || response.status === 403) {
      return { ok: false, error: "unauthorized", diagnostic };
    }
    return { ok: false, error: "fetch_failed", diagnostic };
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  const entries =
    typeof data === "object" &&
    data !== null &&
    Array.isArray((data as Record<string, unknown>).siteEntry)
      ? ((data as Record<string, unknown>).siteEntry as unknown[])
      : [];

  const sites: SearchConsoleSite[] = entries
    .filter((entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null)
    .filter((entry) => typeof entry.siteUrl === "string" && typeof entry.permissionLevel === "string")
    .map((entry) => ({
      siteUrl: entry.siteUrl as string,
      permissionLevel: entry.permissionLevel as string,
    }));

  return { ok: true, sites };
}

// ---------------------------------------------------------------------------
// DataSource selection
// ---------------------------------------------------------------------------

export type SelectSearchConsoleSiteError = "not_connected" | "invalid_site";

export type SelectSearchConsoleSiteResult =
  | { ok: true }
  | { ok: false; error: SelectSearchConsoleSiteError };

/**
 * Saves a verified Search Console site as a DataSource for the current
 * brand's GOOGLE_SEARCH_CONSOLE integration. Upserts on the
 * (integrationId, externalId) unique constraint so re-selecting the same
 * site updates its label/metadata instead of creating a duplicate row.
 *
 * Server-only — call from a Server Function.
 */
export async function selectSearchConsoleDataSource(
  siteUrl: string,
  permissionLevel: string,
): Promise<SelectSearchConsoleSiteResult> {
  if (!siteUrl || !permissionLevel) {
    return { ok: false, error: "invalid_site" };
  }

  const userId = await getCurrentUserId();
  const brandId = await getActiveBrandId(userId);

  const integration = await prisma.integration.findFirst({
    where: { userId, brandId, platform: "GOOGLE_SEARCH_CONSOLE", status: "CONNECTED" },
    select: { id: true },
  });

  if (!integration) {
    return { ok: false, error: "not_connected" };
  }

  // Deactivate all other SC DataSources for this integration so only one
  // source is active at a time — prevents double-counting on the dashboard.
  await prisma.dataSource.updateMany({
    where: { integrationId: integration.id, NOT: { externalId: siteUrl } },
    data: { isActive: false },
  });

  await prisma.dataSource.upsert({
    where: { integrationId_externalId: { integrationId: integration.id, externalId: siteUrl } },
    create: {
      integrationId: integration.id,
      brandId,
      externalId: siteUrl,
      label: siteUrl,
      isActive: true,
      metadata: { siteUrl, permissionLevel },
    },
    update: {
      label: siteUrl,
      isActive: true,
      metadata: { siteUrl, permissionLevel },
    },
  });

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Metric sync (Search Analytics → MetricSnapshot)
// ---------------------------------------------------------------------------

/** `MetricSnapshot.entityType` for query×page breakdown rows. */
const SEARCH_CONSOLE_ENTITY_TYPE = "search_console_query_page";

/** `MetricSnapshot.entityType` for property-level daily totals used by dashboard cards. */
const SEARCH_CONSOLE_PROPERTY_DAY_ENTITY_TYPE = "search_console_property_day";

/** `MetricSnapshot.entityType` for query-level daily rows used by the comparison table. */
const SEARCH_CONSOLE_QUERY_DAY_ENTITY_TYPE = "search_console_query_day";

/** Search Analytics `rowLimit` per paginated request. */
const SYNC_ROW_LIMIT = 5000;

/** Maximum pages per day to prevent runaway pagination. */
const MAX_PAGES_PER_DAY = 10;

/** Upsert batch size — controls how many upserts run in a single $transaction.
 *  Kept small to stay well within `TX_TIMEOUT_MS` on slower connections. */
const UPSERT_BATCH_SIZE = 25;

/** Per-transaction timeout (ms). Prisma's default is 5 000 ms which is too
 *  tight for batched upserts over remote Postgres. */
const TX_TIMEOUT_MS = 20_000;

/**
 * SC search types to sync. The API supports: web, image, video, news, discover,
 * googleNews. Each type is queried separately because the API's `type` filter
 * is exclusive — a single request returns only one type. "discover" requires
 * a domain property (sc-domain:) and may return empty for URL-prefix properties.
 */
const SC_SEARCH_TYPES = ["web"] as const;
type ScSearchType = (typeof SC_SEARCH_TYPES)[number];

export type SyncSearchConsoleMetricsError =
  | "not_connected"
  | "no_data_source"
  | "missing_access_token"
  | "missing_refresh_token"
  | "invalid_grant"
  | "refresh_failed"
  | "unauthorized"
  | "fetch_failed";

export type SyncSearchConsoleMetricsResult =
  | { ok: true; syncedCount: number }
  | { ok: false; error: SyncSearchConsoleMetricsError };

const ALLOWED_LOOKBACK = new Set([7, 30, 90]);

function getCompleteDaysRange(lookbackDays = 7): { startDate: string; endDate: string } {
  const days = ALLOWED_LOOKBACK.has(lookbackDays) ? lookbackDays : 7;
  const now = new Date();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate() - (days - 1)));
  return { startDate: toDateString(start), endDate: toDateString(end) };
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

function toDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Resolves the Search Console site URL for a DataSource — prefers `metadata.siteUrl`, falls back to `externalId`. */
function resolveSiteUrl(dataSource: { externalId: string; metadata: unknown }): string | null {
  const metadata = dataSource.metadata;
  if (metadata && typeof metadata === "object" && !Array.isArray(metadata)) {
    const siteUrl = (metadata as Record<string, unknown>).siteUrl;
    if (typeof siteUrl === "string" && siteUrl) return siteUrl;
  }
  return dataSource.externalId || null;
}

/** Derives a stable `MetricSnapshot.entityId` from query/page. searchType is NOT part of identity -- stored in metadata only. */
function entityIdForQueryPage(query: string, page: string): string {
  return createHash("sha256").update(`${query}\0${page}`).digest("hex");
}

/** Derives a stable entityId from query alone — for query-level (no page) rows. */
function entityIdForQuery(query: string): string {
  return createHash("sha256").update(query).digest("hex");
}

/** Sync mode controls how much data is fetched. */
export type SyncMode = "dashboard" | "full";

/** Options for `syncSearchConsoleMetrics`. All fields are optional — bare calls use defaults. */
export interface SyncSearchConsoleOptions {
  lookbackDays?: 7 | 30 | 90;
  brandId?: string;
  /** "dashboard" skips heavy query×page data. "full" fetches everything. Default: "dashboard". */
  mode?: SyncMode;
  /**
   * Cap on search_console_query_day rows written per calendar day.
   * Pass a low value (e.g. 300) for manual dashboard syncs to bound total row
   * volume to `lookbackDays × topQueriesPerDay`. Omit (or leave undefined) for
   * cron/backfill full syncs, which must remain uncapped.
   */
  topQueriesPerDay?: number;
}

/**
 * Syncs Search Analytics data (date × query × page) for every active Search
 * Console DataSource on a brand, writing/updating MetricSnapshot rows.
 *
 * @param options.lookbackDays Complete UTC days to sync (7, 30, or 90). Default 7.
 *   When > 7, iterates per-day to avoid rowLimit truncation.
 * @param options.brandId Explicit brand to sync. When omitted, resolves from
 *   the active-brand cookie (normal UI flow). Cron passes this explicitly.
 *
 * Also accepts a plain number for backward compat: `syncSearchConsoleMetrics(30)`.
 *
 * Server-only: decrypts the access token in memory and never returns it.
 */
export async function syncSearchConsoleMetrics(options?: number | SyncSearchConsoleOptions): Promise<SyncSearchConsoleMetricsResult> {
  const opts: SyncSearchConsoleOptions = typeof options === "number" ? { lookbackDays: options as 7 | 30 | 90 } : (options ?? {});
  if (!opts.lookbackDays) {
    throw new Error("[search-console] lookbackDays must be explicitly provided");
  }
  const lookbackDays = opts.lookbackDays;
  const mode: SyncMode = opts.mode ?? "dashboard";
  const topQueriesPerDay = opts.topQueriesPerDay;

  const userId = await getCurrentUserId();
  const brandId = opts.brandId ?? await getActiveBrandId(userId);

  const integration = await prisma.integration.findFirst({
    where: { userId, brandId, platform: "GOOGLE_SEARCH_CONSOLE", status: "CONNECTED" },
    select: { id: true },
  });

  if (!integration) {
    return { ok: false, error: "not_connected" };
  }

  const dataSources = await prisma.dataSource.findMany({
    where: { integrationId: integration.id, brandId, isActive: true },
    select: { id: true, externalId: true, metadata: true },
  });

  if (dataSources.length === 0) {
    return { ok: false, error: "no_data_source" };
  }

  const tokenResult = await getValidGoogleAccessToken(integration.id);
  if (!tokenResult.ok) {
    if (tokenResult.error === "not_connected") return { ok: false, error: "not_connected" };
    if (tokenResult.error === "invalid_grant") return { ok: false, error: "invalid_grant" };
    if (tokenResult.error === "missing_refresh_token") return { ok: false, error: "missing_refresh_token" };
    if (tokenResult.error === "refresh_failed") return { ok: false, error: "refresh_failed" };
    return { ok: false, error: "missing_access_token" };
  }
  const { accessToken } = tokenResult;

  const { startDate, endDate } = getCompleteDaysRange(lookbackDays);
  let syncedCount = 0;

  const syncStart = Date.now();

  for (const dataSource of dataSources) {
    const siteUrl = resolveSiteUrl(dataSource);
    if (!siteUrl) continue;

    // 1. Property-level daily totals (lightweight, one API call for all days)
    const dailyResult = await syncPropertyDailyTotals({
      accessToken,
      siteUrl,
      dataSourceId: dataSource.id,
      brandId,
      startDate,
      endDate,
    });
    if (!dailyResult.ok) return dailyResult;
    syncedCount += dailyResult.syncedCount;

    // 2. Query-level daily totals — needed by the dashboard comparison table,
    // so it runs in both dashboard and full modes.
    const queryResult = await syncQueryDailyTotals({
      accessToken,
      siteUrl,
      dataSourceId: dataSource.id,
      brandId,
      startDate,
      endDate,
      topQueriesPerDay,
    });
    if (!queryResult.ok) return queryResult;
    syncedCount += queryResult.syncedCount;

    // 3. Query×page breakdown — heavy, only in full mode (cron/backfill).
    if (mode === "full") {
      const dayRanges = eachDayInRange(startDate, endDate);
      for (const day of dayRanges) {
        const result = await syncSiteMetrics({
          accessToken,
          siteUrl,
          dataSourceId: dataSource.id,
          brandId,
          startDate: day.startDate,
          endDate: day.endDate,
        });
        if (!result.ok) return result;
        syncedCount += result.syncedCount;
      }
    }
  }

  console.log(
    "[search-console] sync complete — " +
    JSON.stringify({ mode, lookbackDays, syncedCount, durationMs: Date.now() - syncStart }),
  );

  await prisma.integration.update({
    where: { id: integration.id },
    data: { lastSyncedAt: new Date() },
  });

  return { ok: true, syncedCount };
}

/** One raw row from a single Search Analytics API response. */
interface SearchAnalyticsRawRow {
  date: string;
  query: string;
  page: string;
  clicks: number | null;
  impressions: number | null;
  ctr: number | null;
  position: number | null;
}

/** Merged row keyed by (date, query, page) — summed across all search types. */
interface MergedSearchRow {
  date: string;
  query: string;
  page: string;
  clicks: number;
  impressions: number;
  searchTypes: ScSearchType[];
}

/**
 * Fetches all paginated rows for one search type from the SC API.
 * Returns raw rows on success, or an error result.
 */
async function fetchSearchTypeRows(params: {
  url: string;
  headers: Record<string, string>;
  siteUrl: string;
  startDate: string;
  endDate: string;
  searchType: ScSearchType;
}): Promise<{ ok: true; rows: SearchAnalyticsRawRow[] } | { ok: false; error: SyncSearchConsoleMetricsError }> {
  const { url, headers, siteUrl, startDate, endDate, searchType } = params;
  const rows: SearchAnalyticsRawRow[] = [];
  let startRow = 0;

  for (let page = 0; page < MAX_PAGES_PER_DAY; page++) {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          startDate,
          endDate,
          type: searchType,
          dimensions: ["date", "query", "page"],
          rowLimit: SYNC_ROW_LIMIT,
          startRow,
        }),
      });
    } catch {
      return { ok: false, error: "fetch_failed" };
    }

    if (response.status === 401 || response.status === 403) {
      const errBody = await response.text().catch(() => "(unreadable)");
      console.error(
        "[search-console] searchAnalytics unauthorized — " +
        JSON.stringify({ status: response.status, siteUrl, body: errBody.slice(0, 500) }),
      );
      return { ok: false, error: "unauthorized" };
    }

    if (!response.ok) {
      const errBody = await response.text().catch(() => "(unreadable)");
      console.error(
        "[search-console] searchAnalytics failed — " +
        JSON.stringify({ status: response.status, siteUrl, searchType, startDate, endDate, startRow, body: errBody.slice(0, 500) }),
      );
      return { ok: false, error: "fetch_failed" };
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      return { ok: false, error: "fetch_failed" };
    }

    const pageRows = parseSearchAnalyticsRows(data);
    rows.push(...pageRows);

    if (pageRows.length < SYNC_ROW_LIMIT) break;
    startRow += pageRows.length;
  }

  return { ok: true, rows };
}

/**
 * Fetches SC data for ALL search types for one site/day, merges rows by
 * (date, query, page) summing clicks/impressions, then upserts one
 * MetricSnapshot per unique (date, query, page). searchType is stored
 * in metadata only — never in entityId.
 */
async function syncSiteMetrics(params: {
  accessToken: string;
  siteUrl: string;
  dataSourceId: string;
  brandId: string;
  startDate: string;
  endDate: string;
}): Promise<SyncSearchConsoleMetricsResult> {
  const { accessToken, siteUrl, dataSourceId, brandId, startDate, endDate } = params;
  const encodedSiteUrl = encodeURIComponent(siteUrl);
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodedSiteUrl}/searchAnalytics/query`;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  };

  // Merge key: "date\0query\0page" → accumulated metrics
  const merged = new Map<string, MergedSearchRow>();

  for (const searchType of SC_SEARCH_TYPES) {
    const result = await fetchSearchTypeRows({ url, headers, siteUrl, startDate, endDate, searchType });
    if (!result.ok) return result;

    for (const row of result.rows) {
      const key = `${row.date}\0${row.query}\0${row.page}`;
      const existing = merged.get(key);
      if (existing) {
        existing.clicks += row.clicks ?? 0;
        existing.impressions += row.impressions ?? 0;
        if (!existing.searchTypes.includes(searchType)) {
          existing.searchTypes.push(searchType);
        }
      } else {
        merged.set(key, {
          date: row.date,
          query: row.query,
          page: row.page,
          clicks: row.clicks ?? 0,
          impressions: row.impressions ?? 0,
          searchTypes: [searchType],
        });
      }
    }
  }

  const mergedRows = Array.from(merged.values());

  for (let i = 0; i < mergedRows.length; i += UPSERT_BATCH_SIZE) {
    const chunk = mergedRows.slice(i, i + UPSERT_BATCH_SIZE);
    await prisma.$transaction(
      chunk.map((row) => {
        const entityId = entityIdForQueryPage(row.query, row.page);
        const date = new Date(`${row.date}T00:00:00.000Z`);
        const data = {
          entityName: row.query,
          clicks: row.clicks,
          impressions: row.impressions,
          ctr: row.impressions > 0 ? row.clicks / row.impressions : null,
          averagePosition: null as number | null,
          metadata: { query: row.query, page: row.page, siteUrl, searchTypes: row.searchTypes },
        };
        return prisma.metricSnapshot.upsert({
          where: {
            dataSourceId_date_entityType_entityId: { dataSourceId, date, entityType: SEARCH_CONSOLE_ENTITY_TYPE, entityId },
          },
          create: { dataSourceId, brandId, date, entityType: SEARCH_CONSOLE_ENTITY_TYPE, entityId, ...data },
          update: data,
        });
      }),
      { timeout: TX_TIMEOUT_MS },
    );
  }

  // Aggregate per date for BrandDailyKpi (across all search types)
  const dailyTotals = new Map<string, { clicks: number; impressions: number }>();
  for (const row of mergedRows) {
    const existing = dailyTotals.get(row.date);
    if (existing) {
      existing.clicks += row.clicks;
      existing.impressions += row.impressions;
    } else {
      dailyTotals.set(row.date, {
        clicks: row.clicks,
        impressions: row.impressions,
      });
    }
  }

  for (const [dateStr, totals] of dailyTotals) {
    try {
      const kpiDate = new Date(`${dateStr}T00:00:00.000Z`);
      await prisma.brandDailyKpi.upsert({
        where: {
          brandId_date_source: { brandId, date: kpiDate, source: "gsc" },
        },
        create: {
          brandId,
          date: kpiDate,
          source: "gsc",
          clicks: totals.clicks,
          impressions: totals.impressions,
        },
        update: {
          clicks: totals.clicks,
          impressions: totals.impressions,
        },
      });
    } catch (err) {
      console.warn("[search-console] KPI write failed (non-blocking)", err);
    }
  }

  return { ok: true, syncedCount: mergedRows.length };
}

/**
 * Fetches property-level daily totals from the SC API using only the "date"
 * dimension. This returns the true property-level clicks/impressions per day,
 * which can be higher than the sum of query×page rows (the SC API filters
 * out low-traffic query×page combinations from dimensional breakdowns).
 * One request covers the full date range — no pagination needed since there's
 * at most one row per day.
 */
async function syncPropertyDailyTotals(params: {
  accessToken: string;
  siteUrl: string;
  dataSourceId: string;
  brandId: string;
  startDate: string;
  endDate: string;
}): Promise<SyncSearchConsoleMetricsResult> {
  const { accessToken, siteUrl, dataSourceId, brandId, startDate, endDate } = params;
  const encodedSiteUrl = encodeURIComponent(siteUrl);

  let response: Response;
  try {
    response = await fetch(
      `https://www.googleapis.com/webmasters/v3/sites/${encodedSiteUrl}/searchAnalytics/query`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          startDate,
          endDate,
          type: "web",
          dimensions: ["date"],
        }),
      },
    );
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  if (response.status === 401 || response.status === 403) {
    const errBody = await response.text().catch(() => "(unreadable)");
    console.error(
      "[search-console] property-day unauthorized — " +
      JSON.stringify({ status: response.status, siteUrl, body: errBody.slice(0, 500) }),
    );
    return { ok: false, error: "unauthorized" };
  }

  if (!response.ok) {
    const errBody = await response.text().catch(() => "(unreadable)");
    console.error(
      "[search-console] property-day failed — " +
      JSON.stringify({ status: response.status, siteUrl, body: errBody.slice(0, 500) }),
    );
    return { ok: false, error: "fetch_failed" };
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  const rawRows =
    typeof data === "object" && data !== null && Array.isArray((data as Record<string, unknown>).rows)
      ? ((data as Record<string, unknown>).rows as unknown[])
      : [];

  let syncedCount = 0;

  for (const entry of rawRows) {
    if (typeof entry !== "object" || entry === null) continue;
    const row = entry as Record<string, unknown>;
    const keys = row.keys;
    if (!Array.isArray(keys) || keys.length < 1) continue;
    const dateStr = keys[0];
    if (typeof dateStr !== "string") continue;

    const clicks = typeof row.clicks === "number" ? Math.round(row.clicks) : null;
    const impressions = typeof row.impressions === "number" ? Math.round(row.impressions) : null;
    const ctr = typeof row.ctr === "number" ? row.ctr : null;
    const position = typeof row.position === "number" ? row.position : null;
    const date = new Date(`${dateStr}T00:00:00.000Z`);
    const entityId = "daily_total";

    await prisma.metricSnapshot.upsert({
      where: {
        dataSourceId_date_entityType_entityId: {
          dataSourceId,
          date,
          entityType: SEARCH_CONSOLE_PROPERTY_DAY_ENTITY_TYPE,
          entityId,
        },
      },
      create: {
        dataSourceId,
        brandId,
        date,
        entityType: SEARCH_CONSOLE_PROPERTY_DAY_ENTITY_TYPE,
        entityId,
        entityName: "Property total",
        clicks,
        impressions,
        ctr,
        averagePosition: position,
        metadata: { siteUrl },
      },
      update: {
        clicks,
        impressions,
        ctr,
        averagePosition: position,
      },
    });
    syncedCount++;
  }

  return { ok: true, syncedCount };
}

/**
 * Fetches query-level daily totals from the SC API using `["date", "query"]`
 * dimensions (no page). This gives the true query-level click/impression
 * counts that match the GSC Queries tab — unlike query×page rows which
 * inflate when a query matches multiple URL variants.
 *
 * Uses pagination (startRow) and batched upserts, same as the query×page sync.
 * One request per day to avoid row-limit truncation.
 */
async function syncQueryDailyTotals(params: {
  accessToken: string;
  siteUrl: string;
  dataSourceId: string;
  brandId: string;
  startDate: string;
  endDate: string;
  topQueriesPerDay?: number;
}): Promise<SyncSearchConsoleMetricsResult> {
  const { accessToken, siteUrl, dataSourceId, brandId, startDate, endDate, topQueriesPerDay } = params;
  const encodedSiteUrl = encodeURIComponent(siteUrl);
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodedSiteUrl}/searchAnalytics/query`;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  };

  const dayRanges = eachDayInRange(startDate, endDate);
  let syncedCount = 0;

  for (const day of dayRanges) {
    const allRows: { date: string; query: string; clicks: number; impressions: number; ctr: number | null; position: number | null }[] = [];
    let startRow = 0;

    for (let page = 0; page < MAX_PAGES_PER_DAY; page++) {
      let response: Response;
      try {
        response = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify({
            startDate: day.startDate,
            endDate: day.endDate,
            type: "web",
            dimensions: ["date", "query"],
            rowLimit: SYNC_ROW_LIMIT,
            startRow,
          }),
        });
      } catch {
        return { ok: false, error: "fetch_failed" };
      }

      if (response.status === 401 || response.status === 403) {
        const errBody = await response.text().catch(() => "(unreadable)");
        console.error(
          "[search-console] query-day unauthorized — " +
          JSON.stringify({ status: response.status, siteUrl, body: errBody.slice(0, 500) }),
        );
        return { ok: false, error: "unauthorized" };
      }

      if (!response.ok) {
        const errBody = await response.text().catch(() => "(unreadable)");
        console.error(
          "[search-console] query-day failed — " +
          JSON.stringify({ status: response.status, siteUrl, body: errBody.slice(0, 500) }),
        );
        return { ok: false, error: "fetch_failed" };
      }

      let data: unknown;
      try {
        data = await response.json();
      } catch {
        return { ok: false, error: "fetch_failed" };
      }

      const rawRows =
        typeof data === "object" && data !== null && Array.isArray((data as Record<string, unknown>).rows)
          ? ((data as Record<string, unknown>).rows as unknown[])
          : [];

      let pageRowCount = 0;
      for (const entry of rawRows) {
        if (typeof entry !== "object" || entry === null) continue;
        const row = entry as Record<string, unknown>;
        const keys = row.keys;
        if (!Array.isArray(keys) || keys.length < 2) continue;
        const [dateStr, query] = keys;
        if (typeof dateStr !== "string" || typeof query !== "string") continue;

        allRows.push({
          date: dateStr,
          query,
          clicks: typeof row.clicks === "number" ? Math.round(row.clicks) : 0,
          impressions: typeof row.impressions === "number" ? Math.round(row.impressions) : 0,
          ctr: typeof row.ctr === "number" ? row.ctr : null,
          position: typeof row.position === "number" ? row.position : null,
        });
        pageRowCount++;
      }

      if (pageRowCount < SYNC_ROW_LIMIT) break;
      startRow += pageRowCount;
    }

    // Cap rows per day for dashboard manual syncs (topQueriesPerDay set).
    // Cron/backfill leave topQueriesPerDay undefined so all rows are written.
    const rowsToUpsert = topQueriesPerDay != null ? allRows.slice(0, topQueriesPerDay) : allRows;

    for (let i = 0; i < rowsToUpsert.length; i += UPSERT_BATCH_SIZE) {
      const chunk = rowsToUpsert.slice(i, i + UPSERT_BATCH_SIZE);
      await prisma.$transaction(
        chunk.map((row) => {
          const entityId = entityIdForQuery(row.query);
          const date = new Date(`${row.date}T00:00:00.000Z`);
          return prisma.metricSnapshot.upsert({
            where: {
              dataSourceId_date_entityType_entityId: {
                dataSourceId,
                date,
                entityType: SEARCH_CONSOLE_QUERY_DAY_ENTITY_TYPE,
                entityId,
              },
            },
            create: {
              dataSourceId,
              brandId,
              date,
              entityType: SEARCH_CONSOLE_QUERY_DAY_ENTITY_TYPE,
              entityId,
              entityName: row.query,
              clicks: row.clicks,
              impressions: row.impressions,
              ctr: row.ctr,
              averagePosition: row.position,
              metadata: { query: row.query },
            },
            update: {
              entityName: row.query,
              clicks: row.clicks,
              impressions: row.impressions,
              ctr: row.ctr,
              averagePosition: row.position,
            },
          });
        }),
        { timeout: TX_TIMEOUT_MS },
      );
    }

    syncedCount += rowsToUpsert.length;
  }

  return { ok: true, syncedCount };
}

/** Validates and narrows the raw Search Analytics API response into typed rows, dropping anything malformed. */
function parseSearchAnalyticsRows(data: unknown): SearchAnalyticsRawRow[] {
  const rawRows =
    typeof data === "object" && data !== null && Array.isArray((data as Record<string, unknown>).rows)
      ? ((data as Record<string, unknown>).rows as unknown[])
      : [];

  const rows: SearchAnalyticsRawRow[] = [];

  for (const entry of rawRows) {
    if (typeof entry !== "object" || entry === null) continue;
    const row = entry as Record<string, unknown>;
    const keys = row.keys;
    if (!Array.isArray(keys) || keys.length < 3) continue;

    const [date, query, page] = keys;
    if (typeof date !== "string" || typeof query !== "string" || typeof page !== "string") continue;

    rows.push({
      date,
      query,
      page,
      clicks: typeof row.clicks === "number" ? row.clicks : null,
      impressions: typeof row.impressions === "number" ? row.impressions : null,
      ctr: typeof row.ctr === "number" ? row.ctr : null,
      position: typeof row.position === "number" ? row.position : null,
    });
  }

  return rows;
}

