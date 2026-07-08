/**
 * Google Analytics 4 integration.
 *
 * Implements GA4 account/property listing, DataSource selection, and metric
 * sync using the Google Analytics Admin API and GA4 Data API.
 *
 * Requires the Google Analytics Admin API to be enabled in Google Cloud
 * Console. The `analytics.readonly` scope granted during OAuth is sufficient.
 */
import { createHash } from "crypto";
import { prisma } from "@/lib/prisma";
import { getActiveBrandId } from "@/lib/brand";
import { getValidGoogleAccessToken } from "../oauth-actions";
import type { IntegrationModule } from "../types";

export const ga4Integration: IntegrationModule = {
  id: "ga4",
  label: "Google Analytics 4",
  description: "Sessions, users, engagement, and conversion data.",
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
// Property listing
// ---------------------------------------------------------------------------

/** A GA4 property available to the connected Google account. */
export interface Ga4Property {
  /** Full resource name, e.g. "properties/12345678". Used as the API identifier. */
  propertyId: string;
  displayName: string;
  /** Full resource name of the parent account, e.g. "accounts/123456". */
  accountId: string;
  accountDisplayName: string;
}

export type Ga4PropertiesError =
  | "not_connected"
  | "missing_access_token"
  | "unauthorized"
  | "fetch_failed";

export type Ga4PropertiesResult =
  | { ok: true; properties: Ga4Property[] }
  | { ok: false; error: Ga4PropertiesError };

/**
 * Lists all GA4 properties available to the current brand's connected Google
 * account, using `GET analyticsadmin.googleapis.com/v1beta/accountSummaries`.
 *
 * Flattens accountSummaries[].propertySummaries[] into a flat Ga4Property[].
 * Pagination is intentionally skipped for the MVP — the default page size
 * (50 account summaries) covers all practical single-operator deployments.
 *
 * Server-only: decrypts the access token in memory and never returns it.
 * Call only from Server Components or Server Functions.
 */
export async function listGa4Properties(): Promise<Ga4PropertiesResult> {
  const userId = await getCurrentUserId();
  const brandId = await getActiveBrandId(userId);

  const integration = await prisma.integration.findFirst({
    where: { userId, brandId, platform: "GOOGLE_ANALYTICS_4", status: "CONNECTED" },
    select: { id: true },
  });

  if (!integration) {
    return { ok: false, error: "not_connected" };
  }

  const tokenResult = await getValidGoogleAccessToken(integration.id);
  if (!tokenResult.ok) {
    if (tokenResult.error === "not_connected") return { ok: false, error: "not_connected" };
    if (tokenResult.error === "invalid_grant" || tokenResult.error === "refresh_failed") return { ok: false, error: "unauthorized" };
    return { ok: false, error: "missing_access_token" };
  }
  const { accessToken } = tokenResult;

  let response: Response;
  try {
    response = await fetch(
      "https://analyticsadmin.googleapis.com/v1beta/accountSummaries",
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  if (response.status === 401 || response.status === 403) {
    return { ok: false, error: "unauthorized" };
  }

  if (!response.ok) {
    return { ok: false, error: "fetch_failed" };
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  const accountSummaries =
    typeof data === "object" &&
    data !== null &&
    Array.isArray((data as Record<string, unknown>).accountSummaries)
      ? ((data as Record<string, unknown>).accountSummaries as unknown[])
      : [];

  const properties: Ga4Property[] = [];

  for (const account of accountSummaries) {
    if (typeof account !== "object" || account === null) continue;
    const acc = account as Record<string, unknown>;

    const accountId =
      typeof acc.account === "string" ? acc.account : null;
    const accountDisplayName =
      typeof acc.displayName === "string" ? acc.displayName : "";

    if (!accountId) continue;

    const propertySummaries = Array.isArray(acc.propertySummaries)
      ? (acc.propertySummaries as unknown[])
      : [];

    for (const prop of propertySummaries) {
      if (typeof prop !== "object" || prop === null) continue;
      const p = prop as Record<string, unknown>;

      const propertyId =
        typeof p.property === "string" ? p.property : null;
      const displayName =
        typeof p.displayName === "string" ? p.displayName : "";

      if (!propertyId) continue;

      properties.push({ propertyId, displayName, accountId, accountDisplayName });
    }
  }

  return { ok: true, properties };
}

// ---------------------------------------------------------------------------
// DataSource selection
// ---------------------------------------------------------------------------

export type SelectGa4DataSourceError = "not_connected" | "invalid_property";

export type SelectGa4DataSourceResult =
  | { ok: true }
  | { ok: false; error: SelectGa4DataSourceError };

/**
 * Saves a GA4 property as a DataSource for the current brand's
 * GOOGLE_ANALYTICS_4 integration. Upserts on (integrationId, externalId) so
 * re-selecting the same property updates its label/metadata in place rather
 * than creating a duplicate row.
 *
 * Server-only — call from a Server Function.
 */
export async function selectGa4DataSource(
  property: Ga4Property,
): Promise<SelectGa4DataSourceResult> {
  if (!property.propertyId || !property.displayName) {
    return { ok: false, error: "invalid_property" };
  }

  const userId = await getCurrentUserId();
  const brandId = await getActiveBrandId(userId);

  const integration = await prisma.integration.findFirst({
    where: { userId, brandId, platform: "GOOGLE_ANALYTICS_4", status: "CONNECTED" },
    select: { id: true },
  });

  if (!integration) {
    return { ok: false, error: "not_connected" };
  }

  const metadata = {
    propertyId: property.propertyId,
    // propertyName is checked by resolveDataSourceLabel in integration-status-card.tsx
    propertyName: property.displayName,
    displayName: property.displayName,
    accountId: property.accountId,
    accountDisplayName: property.accountDisplayName,
  };

  await prisma.dataSource.upsert({
    where: {
      integrationId_externalId: {
        integrationId: integration.id,
        externalId: property.propertyId,
      },
    },
    create: {
      integrationId: integration.id,
      brandId,
      externalId: property.propertyId,
      label: property.displayName,
      isActive: true,
      metadata,
    },
    update: {
      label: property.displayName,
      isActive: true,
      metadata,
    },
  });

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Metric sync
// ---------------------------------------------------------------------------

/** `MetricSnapshot.entityType` for landing-page × channel breakdown rows. */
const GA4_ENTITY_TYPE = "ga4_landing_page_channel";

/** `MetricSnapshot.entityType` for property-level daily total rows used by dashboard metric cards. */
const GA4_PROPERTY_DAY_ENTITY_TYPE = "ga4_property_day";

/** `MetricSnapshot.entityType` for property-level range total rows (no date dimension). */
const GA4_PROPERTY_TOTAL_ENTITY_TYPE = "ga4_property_total";

/** `MetricSnapshot.entityType` for source/medium daily breakdown rows. */
const GA4_SOURCE_MEDIUM_ENTITY_TYPE = "ga4_source_medium";

/** GA4 Data API row limit — small and safe for a manual MVP sync. */
const GA4_SYNC_ROW_LIMIT = 250;

export type SyncGa4MetricsError =
  | "not_connected"
  | "no_data_source"
  | "missing_access_token"
  | "missing_refresh_token"
  | "invalid_grant"
  | "refresh_failed"
  | "unauthorized"
  | "fetch_failed";

/** Result returned by the public `syncGa4Metrics` entry point. */
export type SyncGa4MetricsResult =
  | { ok: true; syncedCount: number; mode: "incremental" | "backfill"; details: string }
  | { ok: false; error: SyncGa4MetricsError };

/** Lightweight result used by internal per-entity sync helpers. */
type InternalSyncResult =
  | { ok: true; syncedCount: number }
  | { ok: false; error: SyncGa4MetricsError };

const ALLOWED_LOOKBACK = new Set([7, 30, 90]);

const INCREMENTAL_LOOKBACK_DAYS = 3;

const RANGE_TOTAL_PERIODS = [1, 7, 30, 90] as const;

function getCompleteDaysRange(lookbackDays: number): { startDate: string; endDate: string } {
  const days = lookbackDays > 0 ? lookbackDays : 7;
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

function ga4EntityId(landingPage: string, channelGroup: string): string {
  return createHash("sha256").update(`${landingPage} ${channelGroup}`).digest("hex");
}

interface Ga4ReportRow {
  date: string;
  landingPage: string;
  channelGroup: string;
  sessions: number | null;
  totalUsers: number | null;
  activeUsers: number | null;
  engagedSessions: number | null;
  conversions: number | null;
  engagementRate: number | null;
}

/** One row from the property-level daily totals report (date dimension only). */
interface Ga4DailyTotalRow {
  date: string;
  sessions: number | null;
  totalUsers: number | null;
  activeUsers: number | null;
  engagedSessions: number | null;
  conversions: number | null;
}

/** Options for `syncGa4Metrics`. All fields are optional — bare calls use defaults. */
export interface SyncGa4Options {
  mode?: "incremental" | "backfill";
  lookbackDays?: 7 | 30 | 90;
  brandId?: string;
}

/**
 * Syncs GA4 landing-page × channel data and property-level daily totals for
 * every active GA4 DataSource on a brand, writing/updating MetricSnapshot rows.
 *
 * Two modes:
 *
 * **backfill** — fetches `lookbackDays` (default 90) of daily rows for all
 * entity types. Used on first connect or when a full refresh is requested.
 *
 * **incremental** (default) — fetches only the last 3 complete days of daily
 * rows (enough to catch GA4's ~48h data-adjustment window) then refreshes the
 * yesterday/7/30/90-day range totals. Much faster for daily updates.
 *
 * If incremental mode detects no existing `ga4_property_day` rows for a data
 * source it automatically falls back to backfill so the dashboard has enough
 * historical data.
 *
 * @param options.brandId Explicit brand to sync. When omitted, resolves from
 *   the active-brand cookie (normal UI flow). Cron passes this explicitly.
 *
 * Also accepts a plain number for backward compat: `syncGa4Metrics(30)`.
 *
 * Server-only: decrypts the access token in memory and never returns it.
 */
export async function syncGa4Metrics(options?: number | SyncGa4Options): Promise<SyncGa4MetricsResult> {
  const opts: SyncGa4Options = typeof options === "number" ? { lookbackDays: options as 7 | 30 | 90 } : (options ?? {});
  const startTime = Date.now();

  const userId = await getCurrentUserId();
  const brandId = opts.brandId ?? await getActiveBrandId(userId);

  const integration = await prisma.integration.findFirst({
    where: { userId, brandId, platform: "GOOGLE_ANALYTICS_4", status: "CONNECTED" },
    select: { id: true },
  });

  if (!integration) return { ok: false, error: "not_connected" };

  const dataSources = await prisma.dataSource.findMany({
    where: { integrationId: integration.id, brandId, isActive: true },
    select: { id: true, externalId: true },
  });

  if (dataSources.length === 0) return { ok: false, error: "no_data_source" };

  const tokenResult = await getValidGoogleAccessToken(integration.id);
  if (!tokenResult.ok) {
    if (tokenResult.error === "not_connected") return { ok: false, error: "not_connected" };
    if (tokenResult.error === "invalid_grant") return { ok: false, error: "invalid_grant" };
    if (tokenResult.error === "missing_refresh_token") return { ok: false, error: "missing_refresh_token" };
    if (tokenResult.error === "refresh_failed") return { ok: false, error: "refresh_failed" };
    return { ok: false, error: "missing_access_token" };
  }
  const { accessToken } = tokenResult;

  let effectiveMode = opts.mode ?? "incremental";
  const lookbackDays = opts.lookbackDays ?? 90;

  if (effectiveMode === "incremental") {
    const existingCount = await prisma.metricSnapshot.count({
      where: {
        brandId,
        entityType: GA4_PROPERTY_DAY_ENTITY_TYPE,
        dataSourceId: { in: dataSources.map((ds) => ds.id) },
      },
    });
    if (existingCount === 0) {
      console.log("[ga4] No existing daily rows — falling back to backfill mode");
      effectiveMode = "backfill";
    }
  }

  const dailyLookback = effectiveMode === "backfill"
    ? (ALLOWED_LOOKBACK.has(lookbackDays) ? lookbackDays : 90)
    : INCREMENTAL_LOOKBACK_DAYS;

  const { startDate, endDate } = getCompleteDaysRange(dailyLookback);
  let syncedCount = 0;
  const counters: Record<string, number> = {};

  function track(entityType: string, count: number) {
    syncedCount += count;
    counters[entityType] = (counters[entityType] ?? 0) + count;
  }

  for (const dataSource of dataSources) {
    const dayRanges = eachDayInRange(startDate, endDate);

    for (const day of dayRanges) {
      const result = await syncPropertyMetrics({
        accessToken,
        propertyId: dataSource.externalId,
        dataSourceId: dataSource.id,
        brandId,
        startDate: day.startDate,
        endDate: day.endDate,
      });
      if (!result.ok) return result;
      track(GA4_ENTITY_TYPE, result.syncedCount);
    }

    const dailyResult = await syncPropertyDailyTotals({
      accessToken,
      propertyId: dataSource.externalId,
      dataSourceId: dataSource.id,
      brandId,
      startDate,
      endDate,
    });
    if (!dailyResult.ok) return dailyResult;
    track(GA4_PROPERTY_DAY_ENTITY_TYPE, dailyResult.syncedCount);

    for (const day of dayRanges) {
      const smResult = await syncPropertySourceMedium({
        accessToken,
        propertyId: dataSource.externalId,
        dataSourceId: dataSource.id,
        brandId,
        startDate: day.startDate,
        endDate: day.endDate,
      });
      if (!smResult.ok) return smResult;
      track(GA4_SOURCE_MEDIUM_ENTITY_TYPE, smResult.syncedCount);
    }

    for (const rDays of RANGE_TOTAL_PERIODS) {
      const fmt = (d: Date) => d.toISOString().slice(0, 10);

      // Current period range total
      const rEnd = new Date(Date.UTC(
        new Date().getUTCFullYear(),
        new Date().getUTCMonth(),
        new Date().getUTCDate() - 1,
      ));
      const rStart = new Date(Date.UTC(
        rEnd.getUTCFullYear(),
        rEnd.getUTCMonth(),
        rEnd.getUTCDate() - (rDays - 1),
      ));
      const rangeResult = await syncPropertyRangeTotals({
        accessToken,
        propertyId: dataSource.externalId,
        dataSourceId: dataSource.id,
        brandId,
        startDate: fmt(rStart),
        endDate: fmt(rEnd),
        rangeDays: rDays,
      });
      if (!rangeResult.ok) return rangeResult;
      track(GA4_PROPERTY_TOTAL_ENTITY_TYPE, rangeResult.syncedCount);

      // Previous period range total (for dashboard comparison)
      const prevEnd = new Date(rStart.getTime() - 86_400_000);
      const prevStart = new Date(Date.UTC(
        prevEnd.getUTCFullYear(),
        prevEnd.getUTCMonth(),
        prevEnd.getUTCDate() - (rDays - 1),
      ));
      const prevResult = await syncPropertyRangeTotals({
        accessToken,
        propertyId: dataSource.externalId,
        dataSourceId: dataSource.id,
        brandId,
        startDate: fmt(prevStart),
        endDate: fmt(prevEnd),
        rangeDays: rDays,
      });
      if (!prevResult.ok) return prevResult;
      track(GA4_PROPERTY_TOTAL_ENTITY_TYPE, prevResult.syncedCount);
    }
  }

  await prisma.integration.update({
    where: { id: integration.id },
    data: { lastSyncedAt: new Date() },
  });

  const durationSec = ((Date.now() - startTime) / 1000).toFixed(1);
  const rangeTotalLabel = RANGE_TOTAL_PERIODS.map((d) => (d === 1 ? "yesterday" : `${d}d`)).join("/");
  const counterParts = Object.entries(counters).map(([k, v]) => `${k}: ${v}`).join(", ");
  const details = effectiveMode === "incremental"
    ? `GA4 incremental sync — updated ${dailyLookback} recent days, refreshed ${rangeTotalLabel} totals, ${syncedCount} rows in ${durationSec}s (${counterParts})`
    : `GA4 backfill sync — ${dailyLookback} days, refreshed ${rangeTotalLabel} totals, ${syncedCount} rows in ${durationSec}s (${counterParts})`;
  console.log(`[ga4] ${details}`);

  return { ok: true, syncedCount, mode: effectiveMode, details };
}

/** Calls the GA4 Data API for one property and upserts the returned rows as MetricSnapshots. */
async function syncPropertyMetrics(params: {
  accessToken: string;
  propertyId: string;
  dataSourceId: string;
  brandId: string;
  startDate: string;
  endDate: string;
}): Promise<InternalSyncResult> {
  const { accessToken, propertyId, dataSourceId, brandId, startDate, endDate } = params;

  let response: Response;
  try {
    response = await fetch(
      `https://analyticsdata.googleapis.com/v1beta/${propertyId}:runReport`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          dateRanges: [{ startDate, endDate }],
          dimensions: [
            { name: "date" },
            { name: "landingPagePlusQueryString" },
            { name: "sessionDefaultChannelGroup" },
          ],
          metrics: [
            { name: "sessions" },
            { name: "totalUsers" },
            { name: "activeUsers" },
            { name: "engagedSessions" },
            { name: "conversions" },
            { name: "engagementRate" },
          ],
          limit: GA4_SYNC_ROW_LIMIT,
        }),
      },
    );
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  if (response.status === 401 || response.status === 403) {
    const errBody = await response.text().catch(() => "(unreadable)");
    console.error("[ga4] runReport unauthorized", {
      status: response.status,
      propertyId,
      body: errBody,
    });
    return { ok: false, error: "unauthorized" };
  }

  if (!response.ok) {
    return { ok: false, error: "fetch_failed" };
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  const rows = parseGa4ReportRows(data);

  for (const row of rows) {
    await upsertGa4Snapshot({ dataSourceId, brandId, row });
  }

  return { ok: true, syncedCount: rows.length };
}

/** Validates and narrows the raw GA4 Data API response into typed rows, dropping anything malformed. */
function parseGa4ReportRows(data: unknown): Ga4ReportRow[] {
  const rawRows =
    typeof data === "object" && data !== null && Array.isArray((data as Record<string, unknown>).rows)
      ? ((data as Record<string, unknown>).rows as unknown[])
      : [];

  const rows: Ga4ReportRow[] = [];

  for (const entry of rawRows) {
    if (typeof entry !== "object" || entry === null) continue;
    const row = entry as Record<string, unknown>;

    const dimVals = Array.isArray(row.dimensionValues) ? (row.dimensionValues as unknown[]) : [];
    const metVals = Array.isArray(row.metricValues) ? (row.metricValues as unknown[]) : [];

    if (dimVals.length < 3 || metVals.length < 6) continue;

    const dimStr = (i: number): string | null => {
      const d = dimVals[i];
      if (typeof d !== "object" || d === null) return null;
      const val = (d as Record<string, unknown>).value;
      return typeof val === "string" ? val : null;
    };

    const metNum = (i: number): number | null => {
      const m = metVals[i];
      if (typeof m !== "object" || m === null) return null;
      const val = (m as Record<string, unknown>).value;
      if (typeof val !== "string") return null;
      const n = parseFloat(val);
      return isNaN(n) ? null : n;
    };

    // GA4 date dimension is YYYYMMDD — convert to YYYY-MM-DD for Date parsing.
    const rawDate = dimStr(0);
    if (!rawDate || rawDate.length !== 8) continue;
    const date = `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`;

    const landingPage = dimStr(1);
    const channelGroup = dimStr(2);
    if (!landingPage || !channelGroup) continue;

    rows.push({
      date,
      landingPage,
      channelGroup,
      sessions: metNum(0),
      totalUsers: metNum(1),
      activeUsers: metNum(2),
      engagedSessions: metNum(3),
      conversions: metNum(4),
      engagementRate: metNum(5),
    });
  }

  return rows;
}

/**
 * Writes or updates one MetricSnapshot row for a GA4 date/landing-page/channel
 * combination. Uses atomic upsert on the (dataSourceId, date, entityType,
 * entityId) unique constraint.
 */
async function upsertGa4Snapshot(params: {
  dataSourceId: string;
  brandId: string;
  row: Ga4ReportRow;
}): Promise<void> {
  const { dataSourceId, brandId, row } = params;
  const entityId = ga4EntityId(row.landingPage, row.channelGroup);
  const date = new Date(`${row.date}T00:00:00.000Z`);

  const data = {
    entityName: row.landingPage,
    sessions: row.sessions !== null ? Math.round(row.sessions) : null,
    users: row.totalUsers !== null ? Math.round(row.totalUsers) : null,
    engagedSessions: row.engagedSessions !== null ? Math.round(row.engagedSessions) : null,
    conversions: row.conversions,
    metadata: {
      landingPage: row.landingPage,
      channelGroup: row.channelGroup,
      activeUsers: row.activeUsers,
      engagementRate: row.engagementRate,
    },
  };

  await prisma.metricSnapshot.upsert({
    where: {
      dataSourceId_date_entityType_entityId: { dataSourceId, date, entityType: GA4_ENTITY_TYPE, entityId },
    },
    create: {
      dataSourceId,
      brandId,
      date,
      entityType: GA4_ENTITY_TYPE,
      entityId,
      ...data,
    },
    update: data,
  });
}

// ---------------------------------------------------------------------------
// Property-level daily totals (ga4_property_day)
// ---------------------------------------------------------------------------

/**
 * Calls the GA4 Data API for one property with only the date dimension —
 * returning one row per day with property-level totals. Users are deduplicated
 * within each day so this avoids the landing-page × channel inflation problem.
 * Writes MetricSnapshot rows with entityType "ga4_property_day".
 */
async function syncPropertyDailyTotals(params: {
  accessToken: string;
  propertyId: string;
  dataSourceId: string;
  brandId: string;
  startDate: string;
  endDate: string;
}): Promise<InternalSyncResult> {
  const { accessToken, propertyId, dataSourceId, brandId, startDate, endDate } = params;

  let response: Response;
  try {
    response = await fetch(
      `https://analyticsdata.googleapis.com/v1beta/${propertyId}:runReport`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          dateRanges: [{ startDate, endDate }],
          dimensions: [{ name: "date" }],
          metrics: [
            { name: "sessions" },
            { name: "totalUsers" },
            { name: "activeUsers" },
            { name: "engagedSessions" },
            { name: "conversions" },
          ],
        }),
      },
    );
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  if (response.status === 401 || response.status === 403) {
    const errBody = await response.text().catch(() => "(unreadable)");
    console.error("[ga4] property-day runReport unauthorized", {
      status: response.status,
      propertyId,
      body: errBody,
    });
    return { ok: false, error: "unauthorized" };
  }

  if (!response.ok) {
    return { ok: false, error: "fetch_failed" };
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  const rows = parseGa4DailyTotalRows(data);

  for (const row of rows) {
    await upsertGa4DailyTotalSnapshot({ dataSourceId, brandId, propertyId, row });

    try {
      const kpiDate = new Date(`${row.date}T00:00:00.000Z`);
      await prisma.brandDailyKpi.upsert({
        where: {
          brandId_date_source: { brandId, date: kpiDate, source: "ga4" },
        },
        create: {
          brandId,
          date: kpiDate,
          source: "ga4",
          users: row.totalUsers !== null ? Math.round(row.totalUsers) : null,
          sessions: row.sessions !== null ? Math.round(row.sessions) : null,
          engagedSessions: row.engagedSessions !== null ? Math.round(row.engagedSessions) : null,
          conversions: row.conversions !== null ? Math.round(row.conversions) : null,
        },
        update: {
          users: row.totalUsers !== null ? Math.round(row.totalUsers) : null,
          sessions: row.sessions !== null ? Math.round(row.sessions) : null,
          engagedSessions: row.engagedSessions !== null ? Math.round(row.engagedSessions) : null,
          conversions: row.conversions !== null ? Math.round(row.conversions) : null,
        },
      });
    } catch (err) {
      console.warn("[ga4] KPI write failed (non-blocking)", err);
    }
  }

  return { ok: true, syncedCount: rows.length };
}

/** Parses the date-only GA4 report response into typed daily-total rows. */
function parseGa4DailyTotalRows(data: unknown): Ga4DailyTotalRow[] {
  const rawRows =
    typeof data === "object" && data !== null && Array.isArray((data as Record<string, unknown>).rows)
      ? ((data as Record<string, unknown>).rows as unknown[])
      : [];

  const rows: Ga4DailyTotalRow[] = [];

  for (const entry of rawRows) {
    if (typeof entry !== "object" || entry === null) continue;
    const row = entry as Record<string, unknown>;

    const dimVals = Array.isArray(row.dimensionValues) ? (row.dimensionValues as unknown[]) : [];
    const metVals = Array.isArray(row.metricValues) ? (row.metricValues as unknown[]) : [];

    if (dimVals.length < 1 || metVals.length < 5) continue;

    const dimStr = (i: number): string | null => {
      const d = dimVals[i];
      if (typeof d !== "object" || d === null) return null;
      const val = (d as Record<string, unknown>).value;
      return typeof val === "string" ? val : null;
    };

    const metNum = (i: number): number | null => {
      const m = metVals[i];
      if (typeof m !== "object" || m === null) return null;
      const val = (m as Record<string, unknown>).value;
      if (typeof val !== "string") return null;
      const n = parseFloat(val);
      return isNaN(n) ? null : n;
    };

    // GA4 date dimension is YYYYMMDD — convert to YYYY-MM-DD for Date parsing.
    const rawDate = dimStr(0);
    if (!rawDate || rawDate.length !== 8) continue;
    const date = `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`;

    rows.push({
      date,
      sessions: metNum(0),
      totalUsers: metNum(1),
      activeUsers: metNum(2),
      engagedSessions: metNum(3),
      conversions: metNum(4),
    });
  }

  return rows;
}

/**
 * Writes or updates one MetricSnapshot row for a GA4 property-level daily total.
 * Uses atomic upsert on the (dataSourceId, date, entityType, entityId) unique
 * constraint. entityId is always "daily_total".
 */
async function upsertGa4DailyTotalSnapshot(params: {
  dataSourceId: string;
  brandId: string;
  propertyId: string;
  row: Ga4DailyTotalRow;
}): Promise<void> {
  const { dataSourceId, brandId, propertyId, row } = params;
  const date = new Date(`${row.date}T00:00:00.000Z`);
  const entityId = "daily_total";

  const data = {
    entityName: "Property total",
    sessions: row.sessions !== null ? Math.round(row.sessions) : null,
    users: row.totalUsers !== null ? Math.round(row.totalUsers) : null,
    engagedSessions: row.engagedSessions !== null ? Math.round(row.engagedSessions) : null,
    conversions: row.conversions,
    metadata: {
      propertyId,
      activeUsers: row.activeUsers,
    },
  };

  await prisma.metricSnapshot.upsert({
    where: {
      dataSourceId_date_entityType_entityId: { dataSourceId, date, entityType: GA4_PROPERTY_DAY_ENTITY_TYPE, entityId },
    },
    create: {
      dataSourceId,
      brandId,
      date,
      entityType: GA4_PROPERTY_DAY_ENTITY_TYPE,
      entityId,
      ...data,
    },
    update: data,
  });
}

// ---------------------------------------------------------------------------
// Source / Medium daily breakdown (ga4_source_medium)
// ---------------------------------------------------------------------------

interface Ga4SourceMediumRow {
  date: string;
  sourceMedium: string;
  activeUsers: number | null;
  sessions: number | null;
  averageSessionDuration: number | null;
  conversions: number | null;
}

function ga4SourceMediumEntityId(sourceMedium: string): string {
  return createHash("sha256").update(sourceMedium).digest("hex");
}

async function syncPropertySourceMedium(params: {
  accessToken: string;
  propertyId: string;
  dataSourceId: string;
  brandId: string;
  startDate: string;
  endDate: string;
}): Promise<InternalSyncResult> {
  const { accessToken, propertyId, dataSourceId, brandId, startDate, endDate } = params;

  let response: Response;
  try {
    response = await fetch(
      `https://analyticsdata.googleapis.com/v1beta/${propertyId}:runReport`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          dateRanges: [{ startDate, endDate }],
          dimensions: [
            { name: "date" },
            { name: "sessionSourceMedium" },
          ],
          metrics: [
            { name: "activeUsers" },
            { name: "sessions" },
            { name: "averageSessionDuration" },
            { name: "keyEvents" },
          ],
          limit: GA4_SYNC_ROW_LIMIT,
        }),
      },
    );
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  if (response.status === 401 || response.status === 403) {
    return { ok: false, error: "unauthorized" };
  }

  if (!response.ok) {
    return { ok: false, error: "fetch_failed" };
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  const rows = parseGa4SourceMediumRows(data);

  for (const row of rows) {
    await upsertGa4SourceMediumSnapshot({ dataSourceId, brandId, row });
  }

  return { ok: true, syncedCount: rows.length };
}

function parseGa4SourceMediumRows(data: unknown): Ga4SourceMediumRow[] {
  const rawRows =
    typeof data === "object" && data !== null && Array.isArray((data as Record<string, unknown>).rows)
      ? ((data as Record<string, unknown>).rows as unknown[])
      : [];

  const rows: Ga4SourceMediumRow[] = [];

  for (const entry of rawRows) {
    if (typeof entry !== "object" || entry === null) continue;
    const row = entry as Record<string, unknown>;

    const dimVals = Array.isArray(row.dimensionValues) ? (row.dimensionValues as unknown[]) : [];
    const metVals = Array.isArray(row.metricValues) ? (row.metricValues as unknown[]) : [];

    if (dimVals.length < 2 || metVals.length < 4) continue;

    const dimStr = (i: number): string | null => {
      const d = dimVals[i];
      if (typeof d !== "object" || d === null) return null;
      const val = (d as Record<string, unknown>).value;
      return typeof val === "string" ? val : null;
    };

    const metNum = (i: number): number | null => {
      const m = metVals[i];
      if (typeof m !== "object" || m === null) return null;
      const val = (m as Record<string, unknown>).value;
      if (typeof val !== "string") return null;
      const n = parseFloat(val);
      return isNaN(n) ? null : n;
    };

    const rawDate = dimStr(0);
    if (!rawDate || rawDate.length !== 8) continue;
    const date = `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`;

    const sourceMedium = dimStr(1);
    if (!sourceMedium) continue;

    rows.push({
      date,
      sourceMedium,
      activeUsers: metNum(0),
      sessions: metNum(1),
      averageSessionDuration: metNum(2),
      conversions: metNum(3),
    });
  }

  return rows;
}

async function upsertGa4SourceMediumSnapshot(params: {
  dataSourceId: string;
  brandId: string;
  row: Ga4SourceMediumRow;
}): Promise<void> {
  const { dataSourceId, brandId, row } = params;
  const entityId = ga4SourceMediumEntityId(row.sourceMedium);
  const date = new Date(`${row.date}T00:00:00.000Z`);

  const data = {
    entityName: row.sourceMedium,
    users: row.activeUsers !== null ? Math.round(row.activeUsers) : null,
    sessions: row.sessions !== null ? Math.round(row.sessions) : null,
    keyEvents: row.conversions,
    metadata: {
      sourceMedium: row.sourceMedium,
      activeUsers: row.activeUsers,
      averageSessionDuration: row.averageSessionDuration,
    },
  };

  await prisma.metricSnapshot.upsert({
    where: {
      dataSourceId_date_entityType_entityId: { dataSourceId, date, entityType: GA4_SOURCE_MEDIUM_ENTITY_TYPE, entityId },
    },
    create: {
      dataSourceId,
      brandId,
      date,
      entityType: GA4_SOURCE_MEDIUM_ENTITY_TYPE,
      entityId,
      ...data,
    },
    update: data,
  });
}

// ---------------------------------------------------------------------------
// Property-level range totals (ga4_property_total)
// ---------------------------------------------------------------------------

interface Ga4RangeTotalRow {
  activeUsers: number | null;
  newUsers: number | null;
  sessions: number | null;
  engagedSessions: number | null;
  keyEvents: number | null;
  engagementRate: number | null;
  averageSessionDuration: number | null;
}

/**
 * Calls the GA4 Data API for one property WITHOUT any dimensions — returning a
 * single row with range-level totals where users are deduplicated across the
 * entire date range. This is the correct way to get "Active users" and
 * "New users" for a date range in GA4.
 */
async function syncPropertyRangeTotals(params: {
  accessToken: string;
  propertyId: string;
  dataSourceId: string;
  brandId: string;
  startDate: string;
  endDate: string;
  rangeDays: number;
}): Promise<InternalSyncResult> {
  const { accessToken, propertyId, dataSourceId, brandId, startDate, endDate, rangeDays } = params;

  let response: Response;
  try {
    response = await fetch(
      `https://analyticsdata.googleapis.com/v1beta/${propertyId}:runReport`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          dateRanges: [{ startDate, endDate }],
          metrics: [
            { name: "activeUsers" },
            { name: "newUsers" },
            { name: "sessions" },
            { name: "engagedSessions" },
            { name: "keyEvents" },
            { name: "engagementRate" },
            { name: "averageSessionDuration" },
          ],
        }),
      },
    );
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  if (response.status === 401 || response.status === 403) {
    const errBody = await response.text().catch(() => "(unreadable)");
    console.error("[ga4] range-total runReport unauthorized", {
      status: response.status,
      propertyId,
      body: errBody,
    });
    return { ok: false, error: "unauthorized" };
  }

  if (!response.ok) {
    return { ok: false, error: "fetch_failed" };
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { ok: false, error: "fetch_failed" };
  }

  const row = parseGa4RangeTotalRow(data);
  if (!row) return { ok: true, syncedCount: 0 };

  await upsertGa4RangeTotalSnapshot({ dataSourceId, brandId, propertyId, endDate, rangeDays, row });
  return { ok: true, syncedCount: 1 };
}

function parseGa4RangeTotalRow(data: unknown): Ga4RangeTotalRow | null {
  const rawRows =
    typeof data === "object" && data !== null && Array.isArray((data as Record<string, unknown>).rows)
      ? ((data as Record<string, unknown>).rows as unknown[])
      : [];

  if (rawRows.length === 0) return null;

  const entry = rawRows[0];
  if (typeof entry !== "object" || entry === null) return null;
  const row = entry as Record<string, unknown>;

  const metVals = Array.isArray(row.metricValues) ? (row.metricValues as unknown[]) : [];
  if (metVals.length < 7) return null;

  const metNum = (i: number): number | null => {
    const m = metVals[i];
    if (typeof m !== "object" || m === null) return null;
    const val = (m as Record<string, unknown>).value;
    if (typeof val !== "string") return null;
    const n = parseFloat(val);
    return isNaN(n) ? null : n;
  };

  return {
    activeUsers: metNum(0),
    newUsers: metNum(1),
    sessions: metNum(2),
    engagedSessions: metNum(3),
    keyEvents: metNum(4),
    engagementRate: metNum(5),
    averageSessionDuration: metNum(6),
  };
}

async function upsertGa4RangeTotalSnapshot(params: {
  dataSourceId: string;
  brandId: string;
  propertyId: string;
  endDate: string;
  rangeDays: number;
  row: Ga4RangeTotalRow;
}): Promise<void> {
  const { dataSourceId, brandId, propertyId, endDate, rangeDays, row } = params;
  const date = new Date(`${endDate}T00:00:00.000Z`);
  const entityId = `range_total_${rangeDays}`;

  const data = {
    entityName: "Property range total",
    users: row.activeUsers !== null ? Math.round(row.activeUsers) : null,
    sessions: row.sessions !== null ? Math.round(row.sessions) : null,
    engagedSessions: row.engagedSessions !== null ? Math.round(row.engagedSessions) : null,
    conversions: row.keyEvents,
    metadata: {
      propertyId,
      rangeDays,
      activeUsers: row.activeUsers,
      newUsers: row.newUsers,
      engagementRate: row.engagementRate,
      averageSessionDuration: row.averageSessionDuration,
    },
  };

  await prisma.metricSnapshot.upsert({
    where: {
      dataSourceId_date_entityType_entityId: { dataSourceId, date, entityType: GA4_PROPERTY_TOTAL_ENTITY_TYPE, entityId },
    },
    create: {
      dataSourceId,
      brandId,
      date,
      entityType: GA4_PROPERTY_TOTAL_ENTITY_TYPE,
      entityId,
      ...data,
    },
    update: data,
  });
}
