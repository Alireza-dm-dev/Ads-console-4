import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getActiveBrandId } from "@/lib/brand";
import { clearOAuthConnection } from "@/modules/integrations/oauth-actions";
import { AlertCircle, Check, CheckCircle2, Circle, Info, Plug, RefreshCw, Settings, Unplug, Upload, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { integrationRegistry } from "@/config/integrations";
import { getIntegrationConnectionStates, getDataSourcesForIntegration } from "@/modules/integrations/actions";
import { PLATFORM_ID_MAP } from "@/modules/integrations/types";
import {
  listSearchConsoleSites,
  selectSearchConsoleDataSource,
  syncSearchConsoleMetrics,
  type SearchConsoleSitesResult,
} from "@/modules/integrations/search-console";
import {
  listGoogleAdsAccounts,
  selectGoogleAdsDataSource,
  syncGoogleAdsMetrics,
  diagnoseGoogleAdsAccess,
  type GoogleAdsAccountsResult,
  type GoogleAdsDiagnosticResult,
} from "@/modules/integrations/google-ads";
import { parseGoogleAdsCampaignCsv, parseGoogleAdsSearchTermsCsv, parseGoogleAdsKeywordsCsv, spreadsheetToCsvText } from "@/modules/integrations/google-ads/csv-import";
import { importGoogleAdsCsvData, type UploadPeriod } from "@/modules/integrations/google-ads/manual-import";
import { parseSearchConsoleQueriesCsv, parseSearchConsolePagesCsv, spreadsheetToCsvText as scSpreadsheetToCsvText } from "@/modules/integrations/search-console/csv-import";
import { importSearchConsoleCsvData } from "@/modules/integrations/search-console/manual-import";
import {
  listGa4Properties,
  selectGa4DataSource,
  syncGa4Metrics,
  type Ga4PropertiesResult,
} from "@/modules/integrations/ga4";
import type { DataSourceSummary, IntegrationConnectionState, PrismaIntegrationPlatform } from "@/modules/integrations/types";

const PLATFORM_LABELS: Record<string, string> = {
  GOOGLE_ADS: "Google Ads",
  GOOGLE_ANALYTICS_4: "Google Analytics 4",
  GOOGLE_SEARCH_CONSOLE: "Search Console",
};

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  google_denied:           "Google connection was cancelled.",
  invalid_state:           "OAuth security check failed. Please try again.",
  missing_oauth_env:       "OAuth environment variables are missing.",
  token_exchange_failed:   "Google token exchange failed. Please try again.",
  missing_access_token:    "Google did not return an access token.",
};

function safeImportErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  // No User row (findFirstOrThrow P2025) or no active Brand
  if (msg.includes("P2025") || msg.includes("No active brand") || msg.includes("findFirstOrThrow")) {
    return "No user or active brand was found. Seed the database or create an active brand, then retry.";
  }
  // Unique constraint collision on Integration (brandId + platform)
  if (msg.includes("P2002") && (msg.includes("brand") || msg.includes("platform") || msg.includes("Integration"))) {
    return "A Google Ads integration already exists for this brand but could not be reused. Check integration ownership and data setup.";
  }
  // Schema not ready: missing table, unknown field, stale generated client, or unapplied migration
  if (
    msg.includes("MetricSnapshot") ||
    msg.includes("does not exist") ||
    msg.includes("migration") ||
    msg.includes("generated client") ||
    msg.includes("Unknown field") ||
    msg.includes("Unknown arg")
  ) {
    return "Database schema is not ready for Google Ads import. Run Prisma migrations and regenerate the client.";
  }
  return "Unexpected import error. Check server logs.";
}

const SYNC_ERROR_MESSAGES: Record<string, string> = {
  not_connected:          "Search Console is not connected.",
  no_data_source:         "Select a Search Console site before syncing.",
  missing_access_token:   "No access token found for Search Console. Try reconnecting.",
  missing_refresh_token:  "Reconnect Search Console. The saved Google token is missing.",
  invalid_grant:          "Reconnect Search Console. The saved token is no longer valid. Disconnect and reconnect.",
  refresh_failed:         "Search Console token could not be refreshed. Reconnect Search Console.",
  unauthorized:           "Google blocked the Search Console sync request (403). The webmasters/v3 API may be inaccessible from this network. Use CSV upload below instead.",
  no_file:                "Please select at least one CSV file to upload.",
  fetch_failed:           "Could not reach Google Search Console. Try again shortly.",
};

const GA4_SYNC_ERROR_MESSAGES: Record<string, string> = {
  not_connected:          "Google Analytics 4 is not connected.",
  no_data_source:         "Select a GA4 property before syncing.",
  missing_access_token:   "No access token found for GA4. Try reconnecting.",
  missing_refresh_token:  "Reconnect Google Analytics 4. The saved Google token is missing.",
  invalid_grant:          "Reconnect Google Analytics 4. The saved token is no longer valid. Disconnect and reconnect.",
  refresh_failed:         "GA4 token could not be refreshed. Reconnect Google Analytics 4.",
  unauthorized:           "Google rejected the GA4 request. Reconnect or check property access.",
  fetch_failed:           "Could not reach the GA4 Data API. Try again shortly.",
};

const GOOGLE_ADS_SYNC_ERROR_MESSAGES: Record<string, string> = {
  not_connected:           "Google Ads is not connected.",
  no_data_source:          "Select a Google Ads account before syncing.",
  missing_access_token:    "No access token found for Google Ads. Try reconnecting.",
  missing_developer_token: "Developer token is missing. Set GOOGLE_ADS_DEVELOPER_TOKEN in .env.",
  invalid_grant:           "Reconnect Google Ads. The saved token is no longer valid. Disconnect and reconnect.",
  refresh_failed:          "Google Ads token could not be refreshed. Reconnect Google Ads.",
  google_ads_auth_401:     "Google Ads authentication was rejected. Reconnect Google Ads and make sure the same Google account has access to this Ads account.",
  google_ads_auth_403:     "Google Ads API access denied (HTTP 403). Check that your developer token has Basic or Standard access level at ads.google.com/aw/apicenter, Google Ads API is enabled in Cloud Console, and the OAuth client belongs to the same Cloud project.",
  fetch_failed:            "Could not reach the Google Ads API. Try again shortly.",
  no_file:                 "Please select at least one CSV file to upload.",
};

// ---------------------------------------------------------------------------
// OAuth readiness — server-side only; checks presence, never exposes values.
// Variable names are confirmed from the OAuth start/callback routes and the
// encryption/state helpers that read them directly.
// ---------------------------------------------------------------------------

const REQUIRED_OAUTH_ENV_VARS = [
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "NEXTAUTH_SECRET",
] as const;

function checkOAuthReadiness(): { ready: boolean; missing: string[] } {
  const missing = REQUIRED_OAUTH_ENV_VARS.filter((name) => !process.env[name]);
  return { ready: missing.length === 0, missing };
}

// ---------------------------------------------------------------------------
// Notification resolver — picks the single most important banner to show.
// Priority: error > db unavailable > sync errors > sync success > connected
// ---------------------------------------------------------------------------

type NotificationType = "error" | "warning" | "success" | "info";

interface Notification {
  type: NotificationType;
  message: string;
}

function resolveNotification({
  errorCode,
  connected,
  syncResult,
  syncCount,
  syncError,
  ga4SyncResult,
  ga4SyncCount,
  ga4SyncError,
  ga4SyncMode,
  googleAdsSyncResult,
  googleAdsSyncCount,
  googleAdsSyncError,
  dbUnavailable,
}: {
  errorCode: string | undefined;
  connected: string | undefined;
  syncResult: string | undefined;
  syncCount: string | undefined;
  syncError: string | undefined;
  ga4SyncResult: string | undefined;
  ga4SyncCount: string | undefined;
  ga4SyncError: string | undefined;
  ga4SyncMode: string | undefined;
  googleAdsSyncResult: string | undefined;
  googleAdsSyncCount: string | undefined;
  googleAdsSyncError: string | undefined;
  dbUnavailable: boolean;
}): Notification | null {
  // OAuth error — highest priority
  if (errorCode) {
    return {
      type: "error",
      message: OAUTH_ERROR_MESSAGES[errorCode] ?? "Google connection failed. Please try again.",
    };
  }

  // DB unavailable
  if (dbUnavailable) {
    return {
      type: "warning",
      message: "Could not reach the database. Run `npx prisma db seed` to initialise demo data, then reload this page.",
    };
  }

  // Sync errors — show the first one found
  if (googleAdsSyncResult === "error") {
    const knownMsg = googleAdsSyncError ? GOOGLE_ADS_SYNC_ERROR_MESSAGES[googleAdsSyncError] : undefined;
    return {
      type: "error",
      message: knownMsg ?? googleAdsSyncError ?? "Google Ads sync failed. Please try again.",
    };
  }
  if (ga4SyncResult === "error") {
    return {
      type: "error",
      message: (ga4SyncError && GA4_SYNC_ERROR_MESSAGES[ga4SyncError]) ?? "GA4 sync failed. Please try again.",
    };
  }
  if (syncResult === "error") {
    return {
      type: "error",
      message: (syncError && SYNC_ERROR_MESSAGES[syncError]) ?? "Search Console sync failed. Please try again.",
    };
  }

  // Sync successes
  if (googleAdsSyncResult === "success") {
    return {
      type: "success",
      message: `Google Ads sync complete — ${googleAdsSyncCount ?? "0"} ${googleAdsSyncCount === "1" ? "row" : "rows"} synced.`,
    };
  }
  if (ga4SyncResult === "success") {
    const modeLabel = ga4SyncMode === "backfill" ? "backfill" : "incremental";
    return {
      type: "success",
      message: `GA4 ${modeLabel} sync complete — ${ga4SyncCount ?? "0"} ${ga4SyncCount === "1" ? "row" : "rows"} synced.`,
    };
  }
  if (syncResult === "success") {
    return {
      type: "success",
      message: `Search Console sync complete — ${syncCount ?? "0"} ${syncCount === "1" ? "row" : "rows"} synced.`,
    };
  }

  // OAuth connection success
  if (connected) {
    return {
      type: "success",
      message: `Connected successfully${PLATFORM_LABELS[connected] ? ` — ${PLATFORM_LABELS[connected]}` : ""}.`,
    };
  }

  return null;
}

export default async function ConnectGooglePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const connected = typeof params.connected === "string" ? params.connected : undefined;
  const errorCode  = typeof params.error    === "string" ? params.error    : undefined;
  const syncResult = typeof params.syncResult === "string" ? params.syncResult : undefined;
  const syncCount  = typeof params.syncCount  === "string" ? params.syncCount  : undefined;
  const syncError  = typeof params.syncError  === "string" ? params.syncError  : undefined;
  const ga4SyncResult = typeof params.ga4SyncResult === "string" ? params.ga4SyncResult : undefined;
  const ga4SyncCount  = typeof params.ga4SyncCount  === "string" ? params.ga4SyncCount  : undefined;
  const ga4SyncError  = typeof params.ga4SyncError  === "string" ? params.ga4SyncError  : undefined;
  const ga4SyncMode   = typeof params.ga4SyncMode   === "string" ? params.ga4SyncMode   : undefined;
  const googleAdsSyncResult = typeof params.googleAdsSyncResult === "string" ? params.googleAdsSyncResult : undefined;
  const googleAdsSyncCount  = typeof params.googleAdsSyncCount  === "string" ? params.googleAdsSyncCount  : undefined;
  const googleAdsSyncError  = typeof params.googleAdsSyncError  === "string" ? params.googleAdsSyncError  : undefined;
  const shouldDiagnose = typeof params.diagnose === "string" && params.diagnose === "google-ads";
  const managePlatform = typeof params.manage === "string" ? params.manage : undefined;
  const confirmDisconnect = typeof params.confirmDisconnect === "string" ? params.confirmDisconnect : undefined;
  const oauthReadiness = checkOAuthReadiness();
  let connectionStates: IntegrationConnectionState[] = [];
  let dbUnavailable = false;

  try {
    connectionStates = await getIntegrationConnectionStates();
  } catch {
    dbUnavailable = true;
  }

  const stateByPlatform = new Map(connectionStates.map((s) => [s.platform, s]));

  // Load data sources for each connected integration in parallel.
  // Failures on individual integrations are silenced — the card renders
  // without a source label rather than crashing the whole page.
  const dataSourcesByPlatform = new Map<string, DataSourceSummary[]>();

  // Set only for Search Console when it's CONNECTED with no DataSource yet —
  // drives the "verified sites" picker on its card.
  const searchConsoleSitesByPlatform = new Map<string, SearchConsoleSitesResult>();
  // Tracks whether the webmasters/v3 API returned an error for this request.
  const scApiBlockedRef = { blocked: false };

  // Set only for Google Ads when it's CONNECTED with no DataSource yet —
  // drives the account picker on its card.
  const googleAdsAccountsByPlatform = new Map<string, GoogleAdsAccountsResult>();

  // Set only for GA4 when it's CONNECTED with no DataSource yet — drives the
  // property picker on its card.
  const ga4PropertiesByPlatform = new Map<string, Ga4PropertiesResult>();

  if (!dbUnavailable) {
    await Promise.all(
      integrationRegistry.map(async (module) => {
        const platform = PLATFORM_ID_MAP[module.id];
        const state = stateByPlatform.get(platform);
        if (!state) return;
        try {
          const sources = await getDataSourcesForIntegration(state.id);
          dataSourcesByPlatform.set(platform, sources);

          const isManagingThis = managePlatform === module.id;

          if (platform === "GOOGLE_ADS" && state.status === "CONNECTED" && (sources.length === 0 || isManagingThis)) {
            googleAdsAccountsByPlatform.set(platform, await listGoogleAdsAccounts());
          }

          if (platform === "GOOGLE_SEARCH_CONSOLE" && state.status === "CONNECTED" && (sources.length === 0 || isManagingThis)) {
            const scResult = await listSearchConsoleSites();
            searchConsoleSitesByPlatform.set(platform, scResult);
            if (!scResult.ok) {
              scApiBlockedRef.blocked = true;
            }
          }

          if (platform === "GOOGLE_ANALYTICS_4" && state.status === "CONNECTED" && (sources.length === 0 || isManagingThis)) {
            ga4PropertiesByPlatform.set(platform, await listGa4Properties());
          }
        } catch {
          // leave this platform's sources empty — card renders normally
        }
      }),
    );
  }

  // Run Google Ads diagnostic when ?diagnose=google-ads is in the URL
  let diagnosticResult: GoogleAdsDiagnosticResult | null = null;
  if (shouldDiagnose && !dbUnavailable) {
    try {
      diagnosticResult = await diagnoseGoogleAdsAccess();
    } catch (err) {
      diagnosticResult = {
        checks: [{ label: "Diagnostic", status: "fail", detail: `Unexpected error: ${err instanceof Error ? err.message : String(err)}` }],
        selectedCustomerId: null,
      };
    }
  }

  /**
   * Saves the selected Google Ads account (submitted via hidden form fields)
   * as a DataSource for the current brand, then revalidates this page so the
   * newly selected account appears in the integration card.
   */
  async function handleSelectGoogleAdsAccount(formData: FormData) {
    "use server";
    const customerId = formData.get("customerId");
    const resourceName = formData.get("resourceName");
    const label = formData.get("label");
    if (
      typeof customerId !== "string" ||
      typeof resourceName !== "string" ||
      typeof label !== "string"
    ) return;
    const descriptiveName = typeof formData.get("descriptiveName") === "string" ? (formData.get("descriptiveName") as string) : undefined;
    const currencyCode = typeof formData.get("currencyCode") === "string" ? (formData.get("currencyCode") as string) : undefined;
    const timeZone = typeof formData.get("timeZone") === "string" ? (formData.get("timeZone") as string) : undefined;
    await selectGoogleAdsDataSource({ customerId, resourceName, label, descriptiveName: descriptiveName || undefined, currencyCode: currencyCode || undefined, timeZone: timeZone || undefined });
    revalidatePath("/connect-google");
  }

  /**
   * Fallback when listAccessibleCustomers fails — the user manually enters
   * their Google Ads customer ID. Normalizes to digits, synthesizes the
   * resource name, and creates the DataSource so Sync can proceed.
   */
  async function handleManualGoogleAdsSource(formData: FormData) {
    "use server";
    const rawId = formData.get("customerId");
    const rawLabel = formData.get("label");
    if (typeof rawId !== "string") return;
    const customerId = rawId.replace(/\D/g, "");
    if (!customerId) return;
    const label = typeof rawLabel === "string" && rawLabel.trim()
      ? rawLabel.trim()
      : `Google Ads account ${customerId}`;
    await selectGoogleAdsDataSource({
      customerId,
      resourceName: `customers/${customerId}`,
      label,
    });
    revalidatePath("/connect-google");
  }

  /**
   * Saves a verified Search Console site (submitted via hidden form fields)
   * as a DataSource for the current brand, then revalidates this page so the
   * newly selected source appears in the integration card.
   */
  async function handleSelectSearchConsoleSite(formData: FormData) {
    "use server";
    const siteUrl = formData.get("siteUrl");
    const permissionLevel = formData.get("permissionLevel");
    if (typeof siteUrl !== "string" || typeof permissionLevel !== "string") return;
    await selectSearchConsoleDataSource(siteUrl, permissionLevel);
    revalidatePath("/connect-google");
  }

  /**
   * Fallback when listSearchConsoleSites fails — the user manually enters
   * their Search Console site URL. Supports URL-prefix properties
   * (https://example.com/) and domain properties (sc-domain:example.com).
   */
  async function handleManualSearchConsoleSite(formData: FormData) {
    "use server";
    const rawUrl = formData.get("siteUrl");
    if (typeof rawUrl !== "string" || !rawUrl.trim()) return;
    const siteUrl = rawUrl.trim();
    await selectSearchConsoleDataSource(siteUrl, "siteOwner");
    revalidatePath("/connect-google");
  }

  /**
   * Saves the selected GA4 property (submitted via hidden form fields) as a
   * DataSource for the current brand, then revalidates this page so the
   * newly selected property appears in the integration card.
   */
  async function handleSelectGa4Property(formData: FormData) {
    "use server";
    const propertyId = formData.get("propertyId");
    const displayName = formData.get("displayName");
    const accountId = formData.get("accountId");
    const accountDisplayName = formData.get("accountDisplayName");
    if (
      typeof propertyId !== "string" ||
      typeof displayName !== "string" ||
      typeof accountId !== "string" ||
      typeof accountDisplayName !== "string"
    ) return;
    await selectGa4DataSource({ propertyId, displayName, accountId, accountDisplayName });
    revalidatePath("/connect-google");
  }

  /**
   * Runs a manual Search Console metric sync (last 30 days) for the current
   * brand's selected DataSource(s). Full 90-day history is handled by the
   * daily cron or backfill script.
   */
  async function handleSyncSearchConsole() {
    "use server";
    // 30 days keeps manual sync fast; cron/backfill handle the full 90-day window.
    // 90-day window covers all dashboard ranges (7/30/90 day).
    // topQueriesPerDay caps search_console_query_day rows per day for speed;
    // uncapped full sync belongs to the cron job.
    const result = await syncSearchConsoleMetrics({ lookbackDays: 90, mode: "dashboard", topQueriesPerDay: 300 });
    revalidatePath("/connect-google");
    if (result.ok) {
      redirect(`/connect-google?syncResult=success&syncCount=${result.syncedCount}`);
    } else {
      redirect(`/connect-google?syncResult=error&syncError=${result.error}`);
    }
  }

  /**
   * Disconnects the submitted platform integration for the current user's
   * active brand. Clears tokens and sets status to NOT_CONNECTED; leaves
   * DataSource and MetricSnapshot rows untouched.
   */
  async function handleDisconnectIntegration(formData: FormData) {
    "use server";
    const platform = formData.get("platform");
    if (typeof platform !== "string" || !platform) return;
    const user = await prisma.user.findFirstOrThrow();
    const activeBrandId = await getActiveBrandId(user.id);
    await clearOAuthConnection({
      platform: platform as PrismaIntegrationPlatform,
      userId: user.id,
      brandId: activeBrandId,
    });
    revalidatePath("/connect-google");
  }

  /**
   * Runs a manual GA4 metric sync for the current brand's selected
   * DataSource(s). Uses incremental mode by default (only recent days +
   * range totals). Falls back to backfill automatically on first sync.
   */
  async function handleSyncGa4() {
    "use server";
    const result = await syncGa4Metrics({ mode: "incremental" });
    revalidatePath("/connect-google");
    if (result.ok) {
      redirect(`/connect-google?ga4SyncResult=success&ga4SyncCount=${result.syncedCount}&ga4SyncMode=${result.mode}`);
    } else {
      redirect(`/connect-google?ga4SyncResult=error&ga4SyncError=${result.error}`);
    }
  }

  /**
   * Runs a manual Google Ads metric sync (last 7 days) for the current
   * brand's selected DataSource(s). Full 90-day history is handled by the
   * daily cron or backfill script.
   */
  async function handleSyncGoogleAds() {
    "use server";
    const result = await syncGoogleAdsMetrics({ lookbackDays: 90 });
    revalidatePath("/connect-google");
    if (result.ok) {
      redirect(`/connect-google?googleAdsSyncResult=success&googleAdsSyncCount=${result.syncedCount}`);
    } else {
      redirect(`/connect-google?googleAdsSyncResult=error&googleAdsSyncError=${result.error}`);
    }
  }

  /**
   * Handles manual Google Ads CSV file upload. Accepts campaign and/or
   * search terms CSVs, parses them, and writes to MetricSnapshot.
   */
  async function handleUploadGoogleAdsCsv(formData: FormData) {
    "use server";

    const uploadSlots = [
      { field: "campaignCsv_7",      label: "Campaign CSV — 7 days",       type: "campaign"    as const, period: 7  as UploadPeriod },
      { field: "campaignCsv_30",     label: "Campaign CSV — 30 days",      type: "campaign"    as const, period: 30 as UploadPeriod },
      { field: "campaignCsv_90",     label: "Campaign CSV — 90 days",      type: "campaign"    as const, period: 90 as UploadPeriod },
      { field: "searchTermsCsv_7",   label: "Search Terms CSV — 7 days",   type: "searchTerms" as const, period: 7  as UploadPeriod },
      { field: "searchTermsCsv_30",  label: "Search Terms CSV — 30 days",  type: "searchTerms" as const, period: 30 as UploadPeriod },
      { field: "searchTermsCsv_90",  label: "Search Terms CSV — 90 days",  type: "searchTerms" as const, period: 90 as UploadPeriod },
      { field: "keywordsCsv_7",      label: "Keywords CSV — 7 days",       type: "keywords"    as const, period: 7  as UploadPeriod },
      { field: "keywordsCsv_30",     label: "Keywords CSV — 30 days",      type: "keywords"    as const, period: 30 as UploadPeriod },
      { field: "keywordsCsv_90",     label: "Keywords CSV — 90 days",      type: "keywords"    as const, period: 90 as UploadPeriod },
    ];

    const filesToProcess: { label: string; type: "campaign" | "searchTerms" | "keywords"; period: UploadPeriod; text: string }[] = [];
    const fileErrors: string[] = [];

    for (const slot of uploadSlots) {
      const raw = formData.get(slot.field);
      if (!(raw instanceof File) || raw.size === 0 || !raw.name) continue;

      const ext = raw.name.split(".").pop()?.toLowerCase();
      if (ext === "xlsx" || ext === "xls") {
        try {
          const buffer = await raw.arrayBuffer();
          const csvText = spreadsheetToCsvText(buffer);
          filesToProcess.push({ label: slot.label, type: slot.type, period: slot.period, text: csvText });
        } catch {
          fileErrors.push(`${slot.label}: Could not read spreadsheet file. Ensure it is a valid XLSX or XLS file.`);
        }
      } else if (ext === "csv" || ext === "txt") {
        filesToProcess.push({ label: slot.label, type: slot.type, period: slot.period, text: await raw.text() });
      } else {
        fileErrors.push(`${slot.label}: Unsupported file type ".${ext}". Upload CSV, XLSX, or XLS.`);
      }
    }

    if (fileErrors.length > 0) {
      redirect(`/connect-google?googleAdsSyncResult=error&googleAdsSyncError=${encodeURIComponent(fileErrors[0])}`);
    }

    if (filesToProcess.length === 0) {
      redirect("/connect-google?googleAdsSyncResult=error&googleAdsSyncError=no_file");
    }

    const errors: string[] = [];
    let totalImported = 0;

    try {
      const user = await prisma.user.findFirstOrThrow();
      const activeBrandId = await getActiveBrandId(user.id);

      for (const item of filesToProcess) {
        if (item.type === "campaign") {
          const parsed = parseGoogleAdsCampaignCsv(item.text);
          if (!parsed.ok) { errors.push(`${item.label}: ${parsed.errors[0]}`); continue; }
          const result = await importGoogleAdsCsvData({ userId: user.id, brandId: activeBrandId, campaignRows: parsed.rows, uploadPeriod: item.period });
          totalImported += result.campaignRowsImported;
        } else if (item.type === "searchTerms") {
          const parsed = parseGoogleAdsSearchTermsCsv(item.text);
          if (!parsed.ok) { errors.push(`${item.label}: ${parsed.errors[0]}`); continue; }
          const result = await importGoogleAdsCsvData({ userId: user.id, brandId: activeBrandId, searchTermRows: parsed.rows, uploadPeriod: item.period });
          totalImported += result.searchTermRowsImported;
        } else {
          const parsed = parseGoogleAdsKeywordsCsv(item.text);
          if (!parsed.ok) { errors.push(`${item.label}: ${parsed.errors[0]}`); continue; }
          const result = await importGoogleAdsCsvData({ userId: user.id, brandId: activeBrandId, keywordRows: parsed.rows, uploadPeriod: item.period });
          totalImported += result.keywordRowsImported;
        }
      }
    } catch (err) {
      console.error("[google-ads-csv-upload] Unexpected error:", err);
      redirect(`/connect-google?googleAdsSyncResult=error&googleAdsSyncError=${encodeURIComponent(safeImportErrorMessage(err))}`);
    }

    if (errors.length > 0) {
      redirect(`/connect-google?googleAdsSyncResult=error&googleAdsSyncError=${encodeURIComponent(errors[0])}`);
    }

    revalidatePath("/connect-google");
    redirect(`/connect-google?googleAdsSyncResult=success&googleAdsSyncCount=${totalImported}`);
  }

  /**
   * Handles manual Search Console CSV file upload. Accepts queries and/or
   * pages CSVs, parses them, and writes to MetricSnapshot.
   */
  async function handleUploadSearchConsoleCsv(formData: FormData) {
    "use server";

    const slots = [
      { field: "scQueriesCsv", label: "Queries CSV", type: "queries" as const },
      { field: "scPagesCsv", label: "Pages CSV", type: "pages" as const },
    ];

    const filesToProcess: { label: string; type: "queries" | "pages"; text: string }[] = [];
    const fileErrors: string[] = [];

    for (const slot of slots) {
      const raw = formData.get(slot.field);
      if (!(raw instanceof File) || raw.size === 0 || !raw.name) continue;

      const ext = raw.name.split(".").pop()?.toLowerCase();
      if (ext === "xlsx" || ext === "xls") {
        try {
          const buffer = await raw.arrayBuffer();
          const csvText = scSpreadsheetToCsvText(buffer);
          filesToProcess.push({ label: slot.label, type: slot.type, text: csvText });
        } catch {
          fileErrors.push(`${slot.label}: Could not read spreadsheet file.`);
        }
      } else if (ext === "csv" || ext === "txt") {
        filesToProcess.push({ label: slot.label, type: slot.type, text: await raw.text() });
      } else {
        fileErrors.push(`${slot.label}: Unsupported file type ".${ext}". Upload CSV, XLSX, or XLS.`);
      }
    }

    if (fileErrors.length > 0) {
      redirect(`/connect-google?syncResult=error&syncError=${encodeURIComponent(fileErrors[0])}`);
    }

    if (filesToProcess.length === 0) {
      redirect("/connect-google?syncResult=error&syncError=no_file");
    }

    const errors: string[] = [];
    let totalImported = 0;

    try {
      const user = await prisma.user.findFirstOrThrow();
      const activeBrandId = await getActiveBrandId(user.id);

      for (const item of filesToProcess) {
        if (item.type === "queries") {
          const parsed = parseSearchConsoleQueriesCsv(item.text);
          if (!parsed.ok) { errors.push(`${item.label}: ${parsed.errors[0]}`); continue; }
          const result = await importSearchConsoleCsvData({ userId: user.id, brandId: activeBrandId, queryRows: parsed.rows });
          totalImported += result.queryRowsImported;
        } else {
          const parsed = parseSearchConsolePagesCsv(item.text);
          if (!parsed.ok) { errors.push(`${item.label}: ${parsed.errors[0]}`); continue; }
          const result = await importSearchConsoleCsvData({ userId: user.id, brandId: activeBrandId, pageRows: parsed.rows });
          totalImported += result.pageRowsImported;
        }
      }
    } catch (err) {
      console.error("[search-console-csv-upload] Unexpected error:", err);
      redirect(`/connect-google?syncResult=error&syncError=${encodeURIComponent("Unexpected import error. Check server logs.")}`);
    }

    if (errors.length > 0) {
      redirect(`/connect-google?syncResult=error&syncError=${encodeURIComponent(errors[0])}`);
    }

    revalidatePath("/connect-google");
    redirect(`/connect-google?syncResult=success&syncCount=${totalImported}`);
  }

  const notification = resolveNotification({
    errorCode,
    connected,
    syncResult,
    syncCount,
    syncError,
    ga4SyncResult,
    ga4SyncCount,
    ga4SyncError,
    ga4SyncMode,
    googleAdsSyncResult,
    googleAdsSyncCount,
    googleAdsSyncError,
    dbUnavailable,
  });

  const TINT: Record<string, string> = {
    "google-ads": "var(--tint-google-ads)",
    ga4: "var(--tint-ga4)",
    "search-console": "var(--tint-search-console)",
  };

  const platformCards = integrationRegistry.map((module) => {
    const platform = PLATFORM_ID_MAP[module.id];
    const state = stateByPlatform.get(platform) ?? null;
    const dataSources = dataSourcesByPlatform.get(platform) ?? [];
    const isConnected = state?.status === "CONNECTED";
    const hasSource = dataSources.length > 0;
    const tint = TINT[module.id] ?? "var(--tint-google-ads)";
    const sourceLabel = dataSources[0]?.label ?? "—";
    const apiBlocked = module.id === "search-console" && scApiBlockedRef.blocked;
    const syncAction = module.id === "search-console" ? (apiBlocked ? undefined : handleSyncSearchConsole)
      : module.id === "ga4" ? handleSyncGa4
      : module.id === "google-ads" ? handleSyncGoogleAds : undefined;
    const steps = [
      { label: "OAuth", done: isConnected },
      { label: "Source", done: hasSource },
      { label: "Sync", done: isConnected && hasSource && !!state?.lastSyncedAt },
    ];
    const isManaging = managePlatform === module.id;
    return { module, platform, state, dataSources, isConnected, hasSource, tint, sourceLabel, syncAction, apiBlocked, steps, isManaging };
  });

  return (
    <div className="dashboard-shell dark relative isolate min-h-full overflow-hidden bg-background text-foreground">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-48 -left-48 size-[34rem] rounded-full bg-[var(--atmosphere-glow-1)] blur-3xl" />
        <div className="absolute -top-40 -right-40 size-[30rem] rounded-full bg-[var(--atmosphere-glow-2)] blur-3xl" />
        <div className="absolute bottom-[-14rem] left-[-10rem] size-[28rem] rounded-full bg-[var(--atmosphere-glow-3)] blur-3xl" />
        <div className="absolute right-[-8rem] bottom-[-16rem] size-[32rem] rounded-full bg-[var(--atmosphere-glow-4)] blur-3xl" />
      </div>

      <div className="relative mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
        {/* Page header */}
        <div className="flex items-start gap-4">
          <div className="flex size-[52px] shrink-0 items-center justify-center rounded-[15px] border border-[var(--tint-google-ads)]/30 bg-[var(--tint-google-ads)]/15 text-[var(--tint-google-ads)]">
            <Plug className="size-6" />
          </div>
          <div>
            <h1 className="text-[28px] font-[680] tracking-tight text-foreground">Integrations</h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              Connect your Google account to import data from Ads, Analytics, and Search Console.
            </p>
          </div>
        </div>

        {/* OAuth not configured */}
        {!oauthReadiness.ready && (
          <div className="flex items-start gap-3 rounded-2xl border border-destructive/20 bg-destructive/5 px-5 py-4">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-destructive">OAuth not configured</span>
              <span className="text-muted-foreground">
                Add the missing environment variables to <code className="rounded bg-[var(--glass-surface)] px-1 py-0.5 text-xs font-mono">.env</code> and restart the dev server:
              </span>
              <div className="flex flex-wrap gap-1.5 mt-1">
                {oauthReadiness.missing.map((name) => (
                  <code key={name} className="rounded bg-[var(--glass-surface)] px-1.5 py-0.5 font-mono text-xs text-destructive">{name}</code>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Notification */}
        {notification && (
          <div className={cn("flex items-start gap-3 rounded-2xl px-5 py-4 text-sm",
            notification.type === "error" ? "border border-destructive/20 bg-destructive/5" :
            notification.type === "success" ? "border border-emerald-500/20 bg-emerald-500/5" :
            "border border-[var(--glass-border)] bg-[var(--glass-surface)]"
          )}>
            {notification.type === "error" ? <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
              : notification.type === "warning" ? <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" />}
            <span className={notification.type === "error" ? "text-destructive" : notification.type === "success" ? "text-emerald-400" : "text-muted-foreground"}>
              {notification.message}
            </span>
          </div>
        )}

        {/* Integration cards */}
        <div className="grid gap-[18px] lg:grid-cols-3">
          {platformCards.map(({ module, platform, dataSources, isConnected, hasSource, tint, sourceLabel, syncAction, apiBlocked, steps, isManaging }) => (
            <div key={module.id} className="relative flex flex-col gap-3.5 rounded-[20px] border border-[var(--glass-border)] bg-[var(--glass-surface)] p-[22px] pb-[18px] shadow-[0_24px_60px_-28px_var(--glass-shadow)] backdrop-blur-[18px] overflow-hidden">
              {/* Accent bar */}
              <div className="absolute inset-x-0 top-0 h-[3px]" style={{ background: `linear-gradient(90deg, ${tint}, transparent)` }} />

              {/* Title + badge */}
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-[17px] font-[680] tracking-tight" style={{ color: tint }}>{module.label}</span>
                <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-wide",
                  isConnected ? "border-emerald-400/30 bg-emerald-400/15 text-emerald-400" : "border-amber-400/30 bg-amber-400/15 text-amber-400"
                )}>
                  <span className={cn("size-1.5 rounded-full", isConnected ? "bg-emerald-400 shadow-[0_0_7px_theme(colors.emerald.400)]" : "bg-amber-400 shadow-[0_0_7px_theme(colors.amber.400)]")} />
                  {isConnected ? "Connected" : "Action needed"}
                </span>
              </div>

              {/* Description */}
              <p className="text-[13px] leading-relaxed text-muted-foreground">{module.description}</p>

              {/* Steps */}
              <div className="flex items-center gap-1.5 border-y border-[var(--glass-border)] py-2.5">
                {steps.map((s, i) => (
                  <span key={s.label} className="contents">
                    <span className={cn("inline-flex items-center gap-1.5 text-[12.5px] font-semibold whitespace-nowrap", s.done ? "" : "text-muted-foreground/40")} style={s.done ? { color: tint } : undefined}>
                      {s.done ? <Check className="size-[13px]" strokeWidth={2.4} /> : <Circle className="size-[13px]" />}
                      {s.label}
                    </span>
                    {i < steps.length - 1 && <span className="mx-0.5 h-px flex-1 min-w-3.5 bg-[var(--glass-border)]" />}
                  </span>
                ))}
              </div>

              {/* Source */}
              <div className="flex flex-col gap-1">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.13em] text-muted-foreground/40">Source</span>
                <span className="font-mono text-sm font-medium text-foreground break-all">{sourceLabel}</span>
              </div>

              {/* Google Ads account picker — shown when connected with no DataSource or managing */}
              {module.id === "google-ads" && isConnected && (!hasSource || isManaging) && (() => {
                const adsResult = googleAdsAccountsByPlatform.get(platform);
                if (!adsResult) return null;

                const LISTING_ERROR_MESSAGES: Record<string, string> = {
                  not_connected: "Google Ads is not connected.",
                  missing_access_token: "No access token. Try reconnecting.",
                  missing_developer_token: "Set GOOGLE_ADS_DEVELOPER_TOKEN in .env.",
                  refresh_failed: "Token refresh failed. Try reconnecting.",
                  google_ads_auth_401: "Authentication rejected. Try reconnecting.",
                  google_ads_auth_403: "Access denied. Check developer token access level at ads.google.com/aw/apicenter and confirm Google Ads API is enabled for the correct Cloud project.",
                  fetch_failed: "Could not reach Google Ads API. Try again.",
                };

                const activeAdsExternalId = dataSources.find(s => s.isActive)?.externalId;
                if (adsResult.ok && adsResult.accounts.length > 0) {
                  return (
                    <div className="flex flex-col gap-2 border-t border-[var(--glass-border)] pt-3">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.13em] text-muted-foreground/40">
                        {isManaging ? "Switch Google Ads account" : "Select Google Ads account"}
                      </span>
                      <div className="flex flex-col gap-1.5 max-h-[200px] overflow-y-auto">
                        {adsResult.accounts.map((account) => {
                          const isActive = activeAdsExternalId === `customers/${account.customerId}` || activeAdsExternalId === account.customerId;
                          return (
                            <form key={account.customerId} action={handleSelectGoogleAdsAccount}>
                              <input type="hidden" name="customerId" value={account.customerId} />
                              <input type="hidden" name="resourceName" value={account.resourceName} />
                              <input type="hidden" name="label" value={account.label} />
                              {account.descriptiveName && <input type="hidden" name="descriptiveName" value={account.descriptiveName} />}
                              {account.currencyCode && <input type="hidden" name="currencyCode" value={account.currencyCode} />}
                              {account.timeZone && <input type="hidden" name="timeZone" value={account.timeZone} />}
                              <button type="submit" className={cn("w-full text-left rounded-[10px] border px-3 py-2 text-[13px] font-medium text-foreground transition-colors cursor-pointer",
                                isActive ? "border-emerald-400/40 bg-emerald-400/10" : "border-[var(--glass-border)] bg-transparent hover:bg-[var(--glass-surface-strong)] hover:border-[var(--glass-highlight)]"
                              )}>
                                <span className="flex items-center gap-1.5">
                                  <span className="block font-semibold">{account.descriptiveName || `Account ${account.customerId}`}</span>
                                  {isActive && <Check className="size-3.5 text-emerald-400" strokeWidth={2.5} />}
                                </span>
                                <span className="block font-mono text-[11px] text-muted-foreground">
                                  {account.customerId}
                                  {account.currencyCode ? ` · ${account.currencyCode}` : ""}
                                </span>
                              </button>
                            </form>
                          );
                        })}
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="flex flex-col gap-2 border-t border-[var(--glass-border)] pt-3">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.13em] text-muted-foreground/40">
                      {adsResult.ok ? "No accounts found" : "Enter Customer ID"}
                    </span>
                    {!adsResult.ok && (
                      <p className="text-[12px] text-destructive">
                        {LISTING_ERROR_MESSAGES[adsResult.error] ?? "Could not list accounts."}
                        {adsResult.hint ? ` ${adsResult.hint}` : ""}
                      </p>
                    )}
                    {adsResult.ok && (
                      <p className="text-[12px] text-muted-foreground">
                        No accessible Google Ads accounts found. Enter a customer ID manually.
                      </p>
                    )}
                    <form action={handleManualGoogleAdsSource} className="flex gap-2">
                      <input
                        name="customerId"
                        type="text"
                        placeholder="123-456-7890"
                        required
                        className="h-9 flex-1 rounded-[10px] border border-[var(--glass-border)] bg-transparent px-3 font-mono text-[13px] text-foreground placeholder:text-muted-foreground/30 transition-colors focus:border-[var(--glass-highlight)] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center rounded-[10px] border border-[var(--glass-highlight)] bg-[var(--glass-surface-strong)] px-3.5 py-2 text-[13px] font-semibold text-foreground transition-colors hover:bg-foreground/15 cursor-pointer"
                      >
                        Select
                      </button>
                    </form>
                  </div>
                );
              })()}

              {/* GA4 property picker — shown when connected with no DataSource or managing */}
              {module.id === "ga4" && isConnected && (!hasSource || isManaging) && (() => {
                const ga4Result = ga4PropertiesByPlatform.get(platform);
                if (!ga4Result) return null;

                const GA4_LISTING_ERROR_MESSAGES: Record<string, string> = {
                  not_connected: "Google Analytics 4 is not connected.",
                  missing_access_token: "No access token. Try reconnecting.",
                  unauthorized: "Analytics Admin API permission denied. Ensure the API is enabled in Google Cloud Console and the OAuth scope includes analytics.readonly.",
                  fetch_failed: "Could not reach Google Analytics Admin API. Try again.",
                };

                const activeGa4ExternalId = dataSources.find(s => s.isActive)?.externalId;
                if (ga4Result.ok && ga4Result.properties.length > 0) {
                  return (
                    <div className="flex flex-col gap-2 border-t border-[var(--glass-border)] pt-3">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.13em] text-muted-foreground/40">
                        {isManaging ? "Switch GA4 property" : "Select GA4 property"}
                      </span>
                      <div className="flex flex-col gap-1.5 max-h-[200px] overflow-y-auto">
                        {ga4Result.properties.map((prop) => {
                          const isActive = activeGa4ExternalId === prop.propertyId;
                          return (
                            <form key={prop.propertyId} action={handleSelectGa4Property}>
                              <input type="hidden" name="propertyId" value={prop.propertyId} />
                              <input type="hidden" name="displayName" value={prop.displayName} />
                              <input type="hidden" name="accountId" value={prop.accountId} />
                              <input type="hidden" name="accountDisplayName" value={prop.accountDisplayName} />
                              <button type="submit" className={cn("w-full text-left rounded-[10px] border px-3 py-2 text-[13px] font-medium text-foreground transition-colors cursor-pointer",
                                isActive ? "border-emerald-400/40 bg-emerald-400/10" : "border-[var(--glass-border)] bg-transparent hover:bg-[var(--glass-surface-strong)] hover:border-[var(--glass-highlight)]"
                              )}>
                                <span className="flex items-center gap-1.5">
                                  <span className="block font-semibold">{prop.displayName}</span>
                                  {isActive && <Check className="size-3.5 text-emerald-400" strokeWidth={2.5} />}
                                </span>
                                <span className="block font-mono text-[11px] text-muted-foreground">
                                  {prop.accountDisplayName} · {prop.propertyId.replace("properties/", "")}
                                </span>
                              </button>
                            </form>
                          );
                        })}
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="flex flex-col gap-2 border-t border-[var(--glass-border)] pt-3">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.13em] text-muted-foreground/40">
                      {ga4Result.ok ? "No properties found" : "Could not list properties"}
                    </span>
                    <p className="text-[12px] text-destructive">
                      {ga4Result.ok
                        ? "No GA4 properties found for this Google account."
                        : GA4_LISTING_ERROR_MESSAGES[ga4Result.error] ?? "Could not list GA4 properties."}
                    </p>
                  </div>
                );
              })()}

              {/* Search Console site picker — shown when connected with no DataSource or managing */}
              {module.id === "search-console" && isConnected && (!hasSource || isManaging) && (() => {
                const scResult = searchConsoleSitesByPlatform.get(platform);
                if (!scResult) return null;

                const projectNumber = process.env.GOOGLE_CLIENT_ID?.split("-")[0] ?? "";
                const enableLink = `https://console.cloud.google.com/apis/library/searchconsole.googleapis.com${projectNumber ? `?project=${projectNumber}` : ""}`;

                const SC_LISTING_ERROR_MESSAGES: Record<string, string> = {
                  not_connected: "Search Console is not connected.",
                  missing_access_token: "No access token. Try reconnecting.",
                  missing_scope: "The token does not include the webmasters.readonly scope. In the Search Console Cloud project → OAuth consent screen → Scopes, add 'webmasters.readonly'. Then disconnect and reconnect Search Console.",
                  invalid_grant: "Disconnect and reconnect Search Console. The saved token is no longer valid (OAuth credentials may have changed).",
                  api_not_enabled: "The Google Search Console API may not be enabled. Enable it in Cloud Console, then retry.",
                  unauthorized: "Google rejected the Search Console request. Disconnect and reconnect, or enter your site URL below.",
                  fetch_failed: "Could not reach Search Console API. Try again.",
                };

                const activeScExternalId = dataSources.find(s => s.isActive)?.externalId;
                if (scResult.ok && scResult.sites.length > 0) {
                  return (
                    <div className="flex flex-col gap-2 border-t border-[var(--glass-border)] pt-3">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.13em] text-muted-foreground/40">
                        {isManaging ? "Switch Search Console site" : "Select Search Console site"}
                      </span>
                      <div className="flex flex-col gap-1.5 max-h-[200px] overflow-y-auto">
                        {scResult.sites.map((site) => {
                          const isActive = activeScExternalId === site.siteUrl;
                          return (
                            <form key={site.siteUrl} action={handleSelectSearchConsoleSite}>
                              <input type="hidden" name="siteUrl" value={site.siteUrl} />
                              <input type="hidden" name="permissionLevel" value={site.permissionLevel} />
                              <button type="submit" className={cn("w-full text-left rounded-[10px] border px-3 py-2 text-[13px] font-medium text-foreground transition-colors cursor-pointer",
                                isActive ? "border-emerald-400/40 bg-emerald-400/10" : "border-[var(--glass-border)] bg-transparent hover:bg-[var(--glass-surface-strong)] hover:border-[var(--glass-highlight)]"
                              )}>
                                <span className="flex items-center gap-1.5">
                                  <span className="block font-semibold">{site.siteUrl}</span>
                                  {isActive && <Check className="size-3.5 text-emerald-400" strokeWidth={2.5} />}
                                </span>
                                <span className="block font-mono text-[11px] text-muted-foreground">
                                  {site.permissionLevel}
                                </span>
                              </button>
                            </form>
                          );
                        })}
                      </div>
                    </div>
                  );
                }

                const scDiagnostic = !scResult.ok && "diagnostic" in scResult ? scResult.diagnostic : undefined;

                return (
                  <div className="flex flex-col gap-2 border-t border-[var(--glass-border)] pt-3">
                    {!scResult.ok ? (
                      <>
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.13em] text-muted-foreground/40">
                          Could not list sites
                        </span>
                        <p className="text-[12px] text-destructive">
                          {SC_LISTING_ERROR_MESSAGES[scResult.error] ?? "Could not list Search Console sites."}
                        </p>
                        {scDiagnostic && (
                          <pre className="rounded-[8px] border border-[var(--glass-border)] bg-background/50 px-3 py-2 font-mono text-[10.5px] leading-relaxed text-muted-foreground/60 overflow-x-auto whitespace-pre-wrap break-all">
{`${scDiagnostic.status} ${scDiagnostic.isHtml ? "HTML" : "JSON"} — ${scDiagnostic.endpoint}
scope: stored=${scDiagnostic.storedHasScScope} live=${scDiagnostic.liveHasScScope ?? "?"}
body: ${scDiagnostic.bodyPreview.slice(0, 250)}`}
                          </pre>
                        )}
                        <div className="flex items-center gap-2 flex-wrap">
                          <a href="/connect-google"
                            className="inline-flex items-center rounded-[10px] border border-[var(--glass-highlight)] bg-[var(--glass-surface-strong)] px-3.5 py-2 text-[13px] font-semibold text-foreground transition-colors hover:bg-foreground/15 cursor-pointer">
                            Retry
                          </a>
                          <a href={enableLink} target="_blank" rel="noopener noreferrer"
                            className="inline-flex items-center rounded-[10px] border border-[var(--glass-border)] bg-transparent px-3.5 py-2 text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-[var(--glass-surface)] hover:text-foreground cursor-pointer">
                            Check API in Cloud Console
                          </a>
                          <a href="/api/debug/search-console" target="_blank"
                            className="inline-flex items-center rounded-[10px] border border-[var(--glass-border)] bg-transparent px-3.5 py-2 text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-[var(--glass-surface)] hover:text-foreground cursor-pointer">
                            Full diagnostic
                          </a>
                        </div>
                      </>
                    ) : (
                      <>
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.13em] text-muted-foreground/40">
                          No sites found
                        </span>
                        <p className="text-[12px] text-muted-foreground">
                          API returned an empty site list. This Google account has no verified Search Console properties. Enter a site URL manually.
                        </p>
                      </>
                    )}
                    <form action={handleManualSearchConsoleSite} className="flex gap-2">
                      <input
                        name="siteUrl"
                        type="text"
                        placeholder="https://example.com or sc-domain:example.com"
                        required
                        className="h-9 flex-1 rounded-[10px] border border-[var(--glass-border)] bg-transparent px-3 font-mono text-[13px] text-foreground placeholder:text-muted-foreground/30 transition-colors focus:border-[var(--glass-highlight)] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center rounded-[10px] border border-[var(--glass-highlight)] bg-[var(--glass-surface-strong)] px-3.5 py-2 text-[13px] font-semibold text-foreground transition-colors hover:bg-foreground/15 cursor-pointer"
                      >
                        Select
                      </button>
                    </form>
                  </div>
                );
              })()}

              {/* Disconnect confirmation — shown inside manage panel */}
              {isManaging && isConnected && confirmDisconnect === module.id && (
                <div className="flex flex-col gap-2.5 rounded-[12px] border border-destructive/25 bg-destructive/5 px-4 py-3">
                  <p className="text-[12.5px] leading-relaxed text-destructive">
                    This will disconnect {module.label} and stop future syncs. Historical imported data will remain.
                  </p>
                  <div className="flex gap-2">
                    <form action={handleDisconnectIntegration}>
                      <input type="hidden" name="platform" value={platform} />
                      <button type="submit" className="inline-flex items-center gap-1.5 rounded-[10px] border border-destructive/40 bg-destructive/15 px-3.5 py-2 text-[13px] font-semibold text-destructive transition-colors hover:bg-destructive/25 cursor-pointer">
                        <Unplug className="size-[15px]" />
                        Confirm disconnect
                      </button>
                    </form>
                    <a href={`/connect-google?manage=${module.id}`}
                      className="inline-flex items-center rounded-[10px] border border-[var(--glass-border)] bg-transparent px-3.5 py-2 text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-[var(--glass-surface)] hover:text-foreground cursor-pointer">
                      Cancel
                    </a>
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="mt-auto flex gap-2 pt-1 flex-wrap">
                {isConnected && !isManaging && (
                  <a href={`/connect-google?manage=${module.id}`}
                    className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--glass-border)] bg-transparent px-3.5 py-2 text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-[var(--glass-surface)] hover:text-foreground hover:border-[var(--glass-highlight)] cursor-pointer">
                    <Settings className="size-[15px]" />
                    Manage
                  </a>
                )}
                {isManaging && isConnected && (
                  <>
                    <a href="/connect-google"
                      className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--glass-highlight)] bg-[var(--glass-surface-strong)] px-3.5 py-2 text-[13px] font-semibold text-foreground transition-colors hover:bg-foreground/15 cursor-pointer">
                      <X className="size-[15px]" />
                      Done
                    </a>
                    {confirmDisconnect !== module.id && (
                      <a href={`/connect-google?manage=${module.id}&confirmDisconnect=${module.id}`}
                        className="inline-flex items-center gap-1.5 rounded-[10px] border border-destructive/30 bg-transparent px-3.5 py-2 text-[13px] font-semibold text-destructive/70 transition-colors hover:bg-destructive/10 hover:text-destructive cursor-pointer">
                        <Unplug className="size-[15px]" />
                        Disconnect
                      </a>
                    )}
                  </>
                )}
                {!isConnected && (() => {
                  const connectHref = module.id === "search-console"
                    ? "/api/auth/google/search-console/start"
                    : `/api/auth/google/start?platform=${platform}`;
                  return oauthReadiness.ready ? (
                    <a href={connectHref}
                      className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--glass-highlight)] bg-[var(--glass-surface-strong)] px-3.5 py-2 text-[13px] font-semibold text-foreground transition-colors hover:bg-foreground/15 cursor-pointer">
                      Connect
                    </a>
                  ) : (
                    <span
                      title={`Missing: ${oauthReadiness.missing.join(", ")}`}
                      className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3.5 py-2 text-[13px] font-semibold text-muted-foreground/40 cursor-not-allowed">
                      Connect
                    </span>
                  );
                })()}
                {isConnected && hasSource && syncAction && !isManaging && (
                  <form action={syncAction}>
                    <button type="submit" className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--glass-highlight)] bg-[var(--glass-surface-strong)] px-3.5 py-2 text-[13px] font-semibold text-foreground transition-colors hover:bg-foreground/15 cursor-pointer">
                      <RefreshCw className="size-[15px]" style={{ color: tint }} />
                      Sync
                    </button>
                  </form>
                )}
                {isConnected && hasSource && apiBlocked && !isManaging && (
                  <a href="#sc-csv-upload"
                    className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--glass-highlight)] bg-[var(--glass-surface-strong)] px-3.5 py-2 text-[13px] font-semibold text-foreground transition-colors hover:bg-foreground/15 cursor-pointer">
                    <Upload className="size-[15px]" style={{ color: tint }} />
                    Import CSV
                  </a>
                )}
                {module.id === "google-ads" && isConnected && !isManaging && (
                  <a
                    href="/connect-google?diagnose=google-ads"
                    className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--glass-border)] bg-transparent px-3.5 py-2 text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-[var(--glass-surface)] hover:text-foreground hover:border-[var(--glass-highlight)] cursor-pointer"
                  >
                    <AlertCircle className="size-[15px]" />
                    Diagnose
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Google Ads diagnostic results */}
        {diagnosticResult && (
          <div className="flex flex-col gap-3 rounded-[20px] border border-amber-400/20 bg-amber-400/5 p-6 shadow-[0_24px_60px_-28px_var(--glass-shadow)] backdrop-blur-[16px]">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="size-5 text-amber-400" />
              <h2 className="text-[17px] font-[680] tracking-tight text-amber-400">
                Google Ads API Diagnostic
              </h2>
              {diagnosticResult.selectedCustomerId && (
                <span className="font-mono text-[12px] text-muted-foreground">
                  Customer: {diagnosticResult.selectedCustomerId}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              {diagnosticResult.checks.map((check, i) => (
                <div key={i} className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-2">
                    <span className={cn(
                      "flex size-[18px] shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                      check.status === "pass" ? "bg-emerald-400/20 text-emerald-400" :
                      check.status === "fail" ? "bg-destructive/20 text-destructive" :
                      "bg-muted-foreground/10 text-muted-foreground/50",
                    )}>
                      {check.status === "pass" ? "✓" : check.status === "fail" ? "✗" : "—"}
                    </span>
                    <span className={cn(
                      "text-[13px] font-semibold",
                      check.status === "pass" ? "text-emerald-400" :
                      check.status === "fail" ? "text-destructive" :
                      "text-muted-foreground/50",
                    )}>
                      {check.label}
                    </span>
                  </div>
                  {check.detail && (
                    <pre className={cn(
                      "ml-[26px] whitespace-pre-wrap break-all font-mono text-[11.5px] leading-relaxed",
                      check.status === "fail" ? "text-destructive/80" : "text-muted-foreground/60",
                    )}>
                      {check.detail}
                    </pre>
                  )}
                </div>
              ))}
            </div>

            <div className="border-t border-amber-400/10 pt-3">
              <a
                href="/connect-google"
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--glass-border)] bg-transparent px-3.5 py-2 text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-[var(--glass-surface)] hover:text-foreground cursor-pointer"
              >
                Dismiss
              </a>
            </div>
          </div>
        )}

        {/* CSV upload section */}
        <div className="flex flex-col rounded-[20px] border border-[var(--glass-border)] bg-[var(--glass-surface)] p-6 shadow-[0_24px_60px_-28px_var(--glass-shadow)] backdrop-blur-[16px]">
          <div className="flex items-start gap-3.5 mb-1.5">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[var(--glass-highlight)] bg-foreground/10 text-foreground">
              <Upload className="size-[19px]" />
            </div>
            <div>
              <h2 className="text-lg font-[680] tracking-tight text-foreground">Upload Google Ads CSV</h2>
              <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
                Export reports from Google Ads as CSV. Title and date-range rows are detected automatically.
                For daily trends, enable the <strong className="font-bold font-mono text-foreground">Day</strong> segment;
                aggregate exports also work. Re-uploading overlapping date ranges updates existing rows.
              </p>
            </div>
          </div>

          <form action={handleUploadGoogleAdsCsv} className="flex flex-col">
            {([
              { prefix: "campaignCsv", title: "Campaign Performance CSV", hint: "dashboard cards + campaign table", cols: "Date, Campaign ID, Campaign, Clicks, Impressions, Cost, Conversions" },
              { prefix: "searchTermsCsv", title: "Search Terms CSV", hint: "Paid vs Organic comparison", cols: "Date, Search term, Campaign ID, Campaign, Ad group ID, Ad group, Clicks, Impressions, Cost, Conversions" },
              { prefix: "keywordsCsv", title: "Keywords CSV", hint: "keyword analysis", cols: "Date, Keyword, Campaign ID, Campaign, Ad group ID, Ad group, Match type, Clicks, Impressions, Cost, Conversions" },
            ] as const).map((t) => (
              <div key={t.prefix} className="flex flex-col gap-2.5 border-t border-[var(--glass-border)] py-4">
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  <span className="text-[15px] font-[650] tracking-tight text-foreground">{t.title}</span>
                  <span className="text-[12.5px] text-muted-foreground/40">{t.hint}</span>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {(["7", "30", "90"] as const).map((p) => (
                    <div key={`${t.prefix}_${p}`} className="flex flex-col gap-1.5">
                      <label htmlFor={`${t.prefix}_${p}`} className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/40">{p} days</label>
                      <input
                        id={`${t.prefix}_${p}`}
                        name={`${t.prefix}_${p}`}
                        type="file"
                        accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                        className="h-9 w-full cursor-pointer rounded-[11px] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-2 text-[12px] text-foreground/85 file:mr-2 file:rounded-lg file:border-0 file:bg-[var(--glass-surface-strong)] file:px-3 file:py-1.5 file:text-[12px] file:font-semibold file:text-foreground file:cursor-pointer transition-colors hover:border-[var(--glass-highlight)]"
                      />
                    </div>
                  ))}
                </div>
                <p className="font-mono text-[11.5px] leading-relaxed text-muted-foreground/40">Columns: {t.cols}</p>
              </div>
            ))}

            <div className="flex items-center gap-4 border-t border-[var(--glass-border)] pt-[18px] mt-[18px] flex-wrap">
              <button type="submit"
                className="inline-flex items-center gap-2 rounded-[11px] bg-foreground/15 px-5 py-2.5 text-sm font-[650] text-foreground shadow-[0_10px_26px_-12px_var(--glass-shadow)] transition-colors hover:bg-foreground/25 cursor-pointer">
                <Upload className="size-4" />
                Import Google Ads
              </button>
              <span className="text-[12.5px] leading-relaxed text-muted-foreground/40 max-w-md">
                CSV, XLSX, or XLS. At least one file required. Apple Numbers files must be exported to CSV or XLSX first.
              </span>
            </div>
          </form>
        </div>

        {/* Search Console CSV upload section */}
        <div id="sc-csv-upload" className="flex flex-col rounded-[20px] border border-[var(--glass-border)] bg-[var(--glass-surface)] p-6 shadow-[0_24px_60px_-28px_var(--glass-shadow)] backdrop-blur-[16px]">
          <div className="flex items-start gap-3.5 mb-1.5">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[var(--glass-highlight)] bg-foreground/10 text-foreground">
              <Upload className="size-[19px]" />
            </div>
            <div>
              <h2 className="text-lg font-[680] tracking-tight text-foreground">Upload Search Console CSV</h2>
              <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
                Export from{" "}
                <a href="https://search.google.com/search-console" target="_blank" rel="noopener noreferrer" className="underline text-foreground/70 hover:text-foreground">
                  Google Search Console
                </a>
                {" "}→ Performance → Export → CSV. Use this when the Search Console API is inaccessible from this network.
              </p>
            </div>
          </div>

          <form action={handleUploadSearchConsoleCsv} className="flex flex-col">
            <div className="flex flex-col gap-2.5 border-t border-[var(--glass-border)] py-4">
              <div className="flex items-baseline gap-2.5 flex-wrap">
                <span className="text-[15px] font-[650] tracking-tight text-foreground">Queries report</span>
                <span className="text-[12.5px] text-muted-foreground/40">top queries with clicks, impressions, CTR, position</span>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="scQueriesCsv" className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/40">Queries CSV</label>
                <input
                  id="scQueriesCsv"
                  name="scQueriesCsv"
                  type="file"
                  accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                  className="h-9 w-full max-w-md cursor-pointer rounded-[11px] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-2 text-[12px] text-foreground/85 file:mr-2 file:rounded-lg file:border-0 file:bg-[var(--glass-surface-strong)] file:px-3 file:py-1.5 file:text-[12px] file:font-semibold file:text-foreground file:cursor-pointer transition-colors hover:border-[var(--glass-highlight)]"
                />
                <p className="font-mono text-[11.5px] leading-relaxed text-muted-foreground/40">Columns: Top queries, Clicks, Impressions, CTR, Position</p>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 border-t border-[var(--glass-border)] py-4">
              <div className="flex items-baseline gap-2.5 flex-wrap">
                <span className="text-[15px] font-[650] tracking-tight text-foreground">Pages report</span>
                <span className="text-[12.5px] text-muted-foreground/40">top pages with clicks, impressions, CTR, position</span>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="scPagesCsv" className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/40">Pages CSV</label>
                <input
                  id="scPagesCsv"
                  name="scPagesCsv"
                  type="file"
                  accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                  className="h-9 w-full max-w-md cursor-pointer rounded-[11px] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-2 text-[12px] text-foreground/85 file:mr-2 file:rounded-lg file:border-0 file:bg-[var(--glass-surface-strong)] file:px-3 file:py-1.5 file:text-[12px] file:font-semibold file:text-foreground file:cursor-pointer transition-colors hover:border-[var(--glass-highlight)]"
                />
                <p className="font-mono text-[11.5px] leading-relaxed text-muted-foreground/40">Columns: Top pages, Clicks, Impressions, CTR, Position</p>
              </div>
            </div>

            <div className="flex items-center gap-4 border-t border-[var(--glass-border)] pt-[18px] mt-[2px] flex-wrap">
              <button type="submit"
                className="inline-flex items-center gap-2 rounded-[11px] bg-foreground/15 px-5 py-2.5 text-sm font-[650] text-foreground shadow-[0_10px_26px_-12px_var(--glass-shadow)] transition-colors hover:bg-foreground/25 cursor-pointer">
                <Upload className="size-4" />
                Import Search Console
              </button>
              <span className="text-[12.5px] leading-relaxed text-muted-foreground/40 max-w-md">
                CSV, XLSX, or XLS. At least one file required.
              </span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
