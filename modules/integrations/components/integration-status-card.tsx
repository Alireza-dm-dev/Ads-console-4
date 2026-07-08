"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Check, Circle, RefreshCw } from "lucide-react";
import type { DataSourceSummary, IntegrationConnectionState, IntegrationId, IntegrationModule } from "@/modules/integrations/types";
import type { IntegrationStatus } from "@/lib/generated/prisma/client";
import type {
  SearchConsoleSite,
  SearchConsoleSitesError,
  SearchConsoleSitesResult,
} from "@/modules/integrations/search-console";
import type {
  Ga4Property,
  Ga4PropertiesError,
  Ga4PropertiesResult,
} from "@/modules/integrations/ga4";
import type {
  GoogleAdsAccount,
  GoogleAdsAccountsError,
  GoogleAdsAccountsResult,
} from "@/modules/integrations/google-ads";

// ---------------------------------------------------------------------------
// Platform tint mapping
// ---------------------------------------------------------------------------

const TINT_VAR: Record<IntegrationId, string> = {
  "google-ads": "var(--tint-google-ads)",
  ga4: "var(--tint-ga4)",
  "search-console": "var(--tint-search-console)",
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type BadgeVariant = "default" | "secondary" | "destructive" | "outline";

function statusLabel(status: IntegrationStatus | undefined): string {
  switch (status) {
    case "CONNECTED":    return "Connected";
    case "ERROR":        return "Error";
    case "EXPIRED":      return "Expired";
    default:             return "Not connected";
  }
}

function statusBadgeVariant(status: IntegrationStatus | undefined): BadgeVariant {
  switch (status) {
    case "CONNECTED": return "default";
    case "ERROR":     return "destructive";
    case "EXPIRED":   return "outline";
    default:          return "secondary";
  }
}

function buttonLabel(status: IntegrationStatus | undefined): string {
  if (status === "CONNECTED") return "Manage";
  if (status === "ERROR" || status === "EXPIRED") return "Reconnect";
  return "Connect";
}

function buttonVariant(status: IntegrationStatus | undefined): "default" | "outline" | "destructive" {
  if (status === "CONNECTED") return "outline";
  if (status === "ERROR" || status === "EXPIRED") return "destructive";
  return "default";
}

/**
 * Picks the best human-readable label for a DataSource, checking known
 * metadata keys before falling back to the stored label, externalId, and id.
 * Never prints the raw metadata object.
 */
function resolveDataSourceLabel(ds: DataSourceSummary): string {
  if (ds.metadata && typeof ds.metadata === "object" && !Array.isArray(ds.metadata)) {
    const meta = ds.metadata as Record<string, unknown>;
    const metaLabel =
      (typeof meta.propertyName === "string" && meta.propertyName) ||
      (typeof meta.siteUrl === "string" && meta.siteUrl) ||
      (typeof meta.customerName === "string" && meta.customerName) ||
      (typeof meta.accountName === "string" && meta.accountName) ||
      (typeof meta.descriptiveName === "string" && meta.descriptiveName);
    if (metaLabel) return metaLabel;
  }
  return ds.label || ds.externalId || ds.id;
}

function formatDate(date: Date | null): string | null {
  if (!date) return null;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(date));
}

// ---------------------------------------------------------------------------
// Step indicators
// ---------------------------------------------------------------------------

/** Three-step progress: OAuth -> Source -> Sync */
function StepIndicator({
  status,
  hasSource,
  hasSynced,
  tintColor,
}: {
  status: IntegrationStatus | undefined;
  hasSource: boolean;
  hasSynced: boolean;
  tintColor: string;
}) {
  const oauthDone = status === "CONNECTED" || status === "ERROR" || status === "EXPIRED";
  const oauthOk = status === "CONNECTED";

  const steps = [
    { label: "OAuth", done: oauthOk, active: !oauthDone },
    { label: "Source", done: hasSource, active: oauthOk && !hasSource },
    { label: "Sync", done: hasSynced, active: oauthOk && hasSource && !hasSynced },
  ];

  return (
    <div className="flex items-center gap-1.5">
      {steps.map((step, i) => (
        <div key={step.label} className="flex items-center gap-1.5">
          {i > 0 && (
            <div
              className="h-px w-3"
              style={{
                backgroundColor: step.done || steps[i - 1].done
                  ? tintColor
                  : "oklch(1 0 0 / 10%)",
              }}
            />
          )}
          <div className="flex items-center gap-1">
            {step.done ? (
              <Check
                className="size-3"
                style={{ color: tintColor }}
              />
            ) : (
              <Circle
                className="size-3"
                style={{
                  color: step.active ? tintColor : "oklch(1 0 0 / 20%)",
                }}
              />
            )}
            <span
              className="text-[10px] font-medium"
              style={{
                color: step.done
                  ? tintColor
                  : step.active
                    ? "oklch(0.708 0 0)"
                    : "oklch(1 0 0 / 25%)",
              }}
            >
              {step.label}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Search Console picker
// ---------------------------------------------------------------------------

const SEARCH_CONSOLE_ERROR_MESSAGES: Record<SearchConsoleSitesError, string> = {
  not_connected: "Connect Search Console to list verified sites.",
  missing_access_token: "No access token found for Search Console. Try reconnecting.",
  missing_scope: "Token missing webmasters.readonly scope. Add it in the Cloud project OAuth consent screen, then reconnect.",
  invalid_grant: "Disconnect and reconnect Search Console. The saved token is no longer valid.",
  api_not_enabled: "The Google Search Console API is not enabled in your Cloud project.",
  unauthorized: "Google rejected the request. Try reconnecting Search Console.",
  fetch_failed: "Could not reach Google Search Console. Try again shortly.",
};

function SearchConsoleSitePicker({
  result,
  onSelect,
}: {
  result: SearchConsoleSitesResult;
  onSelect?: (formData: FormData) => Promise<void>;
}) {
  if (!result.ok) {
    return <span className="text-destructive text-xs">{SEARCH_CONSOLE_ERROR_MESSAGES[result.error]}</span>;
  }

  if (result.sites.length === 0) {
    return <span className="text-xs text-muted-foreground">No verified sites found for this Google account.</span>;
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium text-foreground">Select a verified site</span>
      <ul className="flex flex-col gap-1.5">
        {result.sites.map((site) => (
          <SearchConsoleSiteRow key={site.siteUrl} site={site} onSelect={onSelect} />
        ))}
      </ul>
    </div>
  );
}

function SearchConsoleSiteRow({
  site,
  onSelect,
}: {
  site: SearchConsoleSite;
  onSelect?: (formData: FormData) => Promise<void>;
}) {
  return (
    <li className="flex items-center justify-between gap-2 rounded-md border border-[var(--glass-border)] bg-[var(--glass-surface)] px-2.5 py-2">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm text-foreground">{site.siteUrl}</span>
        <span className="text-[10px] text-muted-foreground">{site.permissionLevel}</span>
      </div>
      {onSelect && (
        <form action={onSelect}>
          <input type="hidden" name="siteUrl" value={site.siteUrl} />
          <input type="hidden" name="permissionLevel" value={site.permissionLevel} />
          <Button type="submit" size="sm" variant="outline" className="h-7 text-xs">
            Select
          </Button>
        </form>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// Google Ads account picker
// ---------------------------------------------------------------------------

const GOOGLE_ADS_ERROR_MESSAGES: Record<GoogleAdsAccountsError, string> = {
  not_connected: "Connect Google Ads to list accessible accounts.",
  missing_access_token: "No access token found for Google Ads. Try reconnecting.",
  missing_developer_token: "Developer token is missing. Set GOOGLE_ADS_DEVELOPER_TOKEN in .env.",
  invalid_grant: "Reconnect Google Ads. Google revoked or expired the saved permission.",
  refresh_failed: "Google Ads token could not be refreshed. Reconnect Google Ads for this project.",
  google_ads_auth_401: "Google Ads authentication was rejected. Reconnect Google Ads and make sure the same Google account has access to this Ads account.",
  google_ads_auth_403: "Google Ads access was denied. Check developer token status, Google Ads API enabled in Cloud Console, and account permissions.",
  fetch_failed: "Could not load Google Ads accounts. Try again shortly.",
};

function GoogleAdsAccountPicker({
  result,
  onSelect,
}: {
  result: GoogleAdsAccountsResult;
  onSelect?: (formData: FormData) => Promise<void>;
}) {
  if (!result.ok) {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-destructive text-xs">{GOOGLE_ADS_ERROR_MESSAGES[result.error]}</span>
        {result.hint && result.hint !== "(no detail)" && (
          <code className="rounded bg-[var(--glass-surface)] px-2 py-1 text-[10px] text-muted-foreground">
            {result.hint}
          </code>
        )}
        <span className="text-[10px] text-muted-foreground">
          Sync becomes available after selecting a Google Ads account.
        </span>
      </div>
    );
  }

  if (result.accounts.length === 0) {
    return <span className="text-xs text-muted-foreground">No Google Ads accounts found for this Google account.</span>;
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium text-foreground">Select an account</span>
      <ul className="flex flex-col gap-1.5">
        {result.accounts.map((account) => (
          <GoogleAdsAccountRow key={account.customerId} account={account} onSelect={onSelect} />
        ))}
      </ul>
    </div>
  );
}

function GoogleAdsAccountRow({
  account,
  onSelect,
}: {
  account: GoogleAdsAccount;
  onSelect?: (formData: FormData) => Promise<void>;
}) {
  return (
    <li className="flex items-center justify-between gap-2 rounded-md border border-[var(--glass-border)] bg-[var(--glass-surface)] px-2.5 py-2">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm text-foreground">{account.label}</span>
        <span className="text-[10px] text-muted-foreground">{account.resourceName}</span>
      </div>
      {onSelect && (
        <form action={onSelect}>
          <input type="hidden" name="customerId" value={account.customerId} />
          <input type="hidden" name="resourceName" value={account.resourceName} />
          <input type="hidden" name="label" value={account.label} />
          <Button type="submit" size="sm" variant="outline" className="h-7 text-xs">
            Select
          </Button>
        </form>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// GA4 property picker
// ---------------------------------------------------------------------------

const GA4_ERROR_MESSAGES: Record<Ga4PropertiesError, string> = {
  not_connected: "Connect Google Analytics 4 to list properties.",
  missing_access_token: "No access token found for GA4. Try reconnecting.",
  unauthorized: "Google rejected the request. Try reconnecting GA4.",
  fetch_failed: "Could not reach the Google Analytics Admin API. Try again shortly.",
};

function Ga4PropertyPicker({
  result,
  onSelect,
}: {
  result: Ga4PropertiesResult;
  onSelect?: (formData: FormData) => Promise<void>;
}) {
  if (!result.ok) {
    return <span className="text-destructive text-xs">{GA4_ERROR_MESSAGES[result.error]}</span>;
  }

  if (result.properties.length === 0) {
    return <span className="text-xs text-muted-foreground">No GA4 properties found for this Google account.</span>;
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium text-foreground">Select a property</span>
      <ul className="flex flex-col gap-1.5">
        {result.properties.map((property) => (
          <Ga4PropertyRow key={property.propertyId} property={property} onSelect={onSelect} />
        ))}
      </ul>
    </div>
  );
}

function Ga4PropertyRow({
  property,
  onSelect,
}: {
  property: Ga4Property;
  onSelect?: (formData: FormData) => Promise<void>;
}) {
  return (
    <li className="flex items-center justify-between gap-2 rounded-md border border-[var(--glass-border)] bg-[var(--glass-surface)] px-2.5 py-2">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm text-foreground">{property.displayName}</span>
        <span className="text-[10px] text-muted-foreground">{property.accountDisplayName}</span>
      </div>
      {onSelect && (
        <form action={onSelect}>
          <input type="hidden" name="propertyId" value={property.propertyId} />
          <input type="hidden" name="displayName" value={property.displayName} />
          <input type="hidden" name="accountId" value={property.accountId} />
          <input type="hidden" name="accountDisplayName" value={property.accountDisplayName} />
          <Button type="submit" size="sm" variant="outline" className="h-7 text-xs">
            Select
          </Button>
        </form>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export interface IntegrationStatusCardProps {
  module: IntegrationModule;
  state: IntegrationConnectionState | null;
  /** Optional list of connected accounts/properties/sites for this integration. */
  dataSources?: DataSourceSummary[];
  /**
   * When provided, the Connect / Reconnect button becomes a live link to this
   * URL (e.g. `/api/auth/google/start?platform=GOOGLE_ADS`).
   * CONNECTED status always shows a disabled Manage button regardless.
   */
  startOAuthHref?: string;
  /**
   * Search Console only: result of listing the connected account's verified
   * sites, loaded when this card is CONNECTED with no DataSource yet.
   */
  searchConsoleSites?: SearchConsoleSitesResult | null;
  /**
   * Search Console only: Server Function that saves a selected site as a
   * DataSource and revalidates the page.
   */
  onSelectSearchConsoleSite?: (formData: FormData) => Promise<void>;
  /**
   * Search Console only: Server Function that runs a manual metric sync for
   * the selected DataSource(s) and redirects with a result banner.
   */
  onSyncSearchConsole?: (formData: FormData) => Promise<void>;
  /**
   * Google Ads only: result of listing the connected account's accessible
   * customer accounts, loaded when this card is CONNECTED with no DataSource yet.
   */
  googleAdsAccounts?: GoogleAdsAccountsResult | null;
  /**
   * Google Ads only: Server Function that saves a selected account as a
   * DataSource and revalidates the page.
   */
  onSelectGoogleAdsAccount?: (formData: FormData) => Promise<void>;
  /**
   * Google Ads only: Server Function that runs a manual campaign metric sync
   * for the selected DataSource(s) and redirects with a result banner.
   */
  onSyncGoogleAds?: (formData: FormData) => Promise<void>;
  /**
   * GA4 only: result of listing the connected account's GA4 properties, loaded
   * when this card is CONNECTED with no DataSource yet.
   */
  ga4Properties?: Ga4PropertiesResult | null;
  /**
   * GA4 only: Server Function that saves a selected property as a DataSource
   * and revalidates the page.
   */
  onSelectGa4Property?: (formData: FormData) => Promise<void>;
  /**
   * GA4 only: Server Function that runs a manual metric sync for the selected
   * DataSource(s) and redirects with a result banner.
   */
  onSyncGa4?: (formData: FormData) => Promise<void>;
  /**
   * When false, Connect / Reconnect buttons are disabled and show a tooltip
   * explaining that OAuth environment variables are missing. Defaults to true.
   */
  oauthReady?: boolean;
  /**
   * When provided, the Manage button is enabled for CONNECTED integrations and
   * shows an inline disconnect confirmation. The form submits `platform` (the
   * Prisma IntegrationPlatform enum value) as a hidden field.
   */
  onDisconnect?: (formData: FormData) => Promise<void>;
  /**
   * Google Ads only: Server Function that manually saves a customer ID as a
   * DataSource when automatic account listing fails.
   */
  onManualGoogleAdsSource?: (formData: FormData) => Promise<void>;
}

export function IntegrationStatusCard({
  module,
  state,
  dataSources,
  startOAuthHref,
  googleAdsAccounts,
  onSelectGoogleAdsAccount,
  onSyncGoogleAds,
  searchConsoleSites,
  onSelectSearchConsoleSite,
  onSyncSearchConsole,
  ga4Properties,
  onSelectGa4Property,
  onSyncGa4,
  oauthReady = true,
  onDisconnect,
  onManualGoogleAdsSource,
}: IntegrationStatusCardProps) {
  const [showDisconnect, setShowDisconnect] = useState(false);
  const [showMeta, setShowMeta] = useState(false);
  const status = state?.status;
  const connectedAt = formatDate(state?.connectedAt ?? null);
  const lastSyncedAt = formatDate(state?.lastSyncedAt ?? null);
  const tokenExpiresAt = formatDate(state?.tokenExpiresAt ?? null);
  const scopeCount = state?.scopes?.length ?? 0;
  const tintColor = TINT_VAR[module.id];
  const hasSource = !!dataSources && dataSources.length > 0;
  const hasSynced = !!state?.lastSyncedAt;
  const hasMeta = !!(connectedAt || lastSyncedAt || tokenExpiresAt || scopeCount > 0);

  return (
    <TooltipProvider>
      <div
        className="group relative flex flex-col rounded-xl border border-[var(--glass-border)] bg-card overflow-hidden"
      >
        {/* Tinted top accent bar */}
        <div
          className="h-px w-full"
          style={{ backgroundColor: tintColor }}
        />

        {/* Card header */}
        <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-3">
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center gap-2">
              <h3
                className="text-sm font-semibold tracking-tight"
                style={{ color: tintColor }}
              >
                {module.label}
              </h3>
              <Badge
                variant={statusBadgeVariant(status)}
                className="shrink-0 text-[10px] px-1.5 py-0"
              >
                {statusLabel(status)}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {module.description}
            </p>
          </div>
        </div>

        {/* Step progress */}
        <div className="px-4 pb-3">
          <StepIndicator
            status={status}
            hasSource={hasSource}
            hasSynced={hasSynced}
            tintColor={tintColor}
          />
        </div>

        {/* Card body */}
        <div className="flex flex-col gap-3 px-4 pb-4 text-sm text-muted-foreground flex-1">
          {/* Selected source — prominent when present */}
          {hasSource && (
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                {dataSources.length === 1 ? "Source" : "Sources"}
              </span>
              {dataSources.length === 1 ? (
                <span className="text-sm font-medium text-foreground">
                  {resolveDataSourceLabel(dataSources[0])}
                </span>
              ) : (
                <ul className="flex flex-col gap-0.5">
                  {dataSources.map((ds) => (
                    <li key={ds.id} className="flex items-center gap-1.5 text-sm text-foreground">
                      <span
                        className="mt-0.5 size-1 shrink-0 rounded-full"
                        style={{ backgroundColor: tintColor }}
                      />
                      {resolveDataSourceLabel(ds)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Connection metadata — collapsed by default */}
          {hasMeta && (
            <div className="flex flex-col gap-1">
              <button
                type="button"
                onClick={() => setShowMeta(!showMeta)}
                className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors cursor-pointer w-fit"
              >
                <span>{showMeta ? "Hide details" : "Details"}</span>
                <svg
                  className={`size-2.5 transition-transform ${showMeta ? "rotate-180" : ""}`}
                  fill="none"
                  viewBox="0 0 10 6"
                >
                  <path
                    d="M1 1l4 4 4-4"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              {showMeta && (
                <div className="flex flex-col gap-0.5 text-xs text-muted-foreground rounded-md bg-[var(--glass-surface)] px-2.5 py-2 mt-1">
                  {connectedAt && (
                    <div className="flex justify-between gap-2">
                      <span>Connected</span>
                      <span className="text-foreground/70">{connectedAt}</span>
                    </div>
                  )}
                  {lastSyncedAt && (
                    <div className="flex justify-between gap-2">
                      <span>Last synced</span>
                      <span className="text-foreground/70">{lastSyncedAt}</span>
                    </div>
                  )}
                  {tokenExpiresAt && (
                    <div className="flex justify-between gap-2">
                      <span>Token expires</span>
                      <span className="text-foreground/70">{tokenExpiresAt}</span>
                    </div>
                  )}
                  {scopeCount > 0 && (
                    <div className="flex justify-between gap-2">
                      <span>Scopes</span>
                      <span className="text-foreground/70">{scopeCount}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* No connection, no source */}
          {!state && !hasSource && (
            <span className="text-xs text-muted-foreground">
              Not connected yet.
            </span>
          )}

          {/* Connected but no source selected */}
          {status === "CONNECTED" && !hasSource && (
            <span className="text-xs text-muted-foreground">
              Select an account to enable sync.
            </span>
          )}

          {/* Google Ads account picker */}
          {module.id === "google-ads" &&
            status === "CONNECTED" &&
            !hasSource &&
            googleAdsAccounts && (
              <GoogleAdsAccountPicker result={googleAdsAccounts} onSelect={onSelectGoogleAdsAccount} />
            )}

          {/* Google Ads manual fallback form */}
          {module.id === "google-ads" &&
            status === "CONNECTED" &&
            !hasSource &&
            googleAdsAccounts && !googleAdsAccounts.ok &&
            onManualGoogleAdsSource && (
              <div className="flex flex-col gap-2 rounded-md border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3 py-2.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-foreground">
                  Manual account setup
                </span>
                <p className="text-[11px] text-muted-foreground">
                  Enter your Google Ads account Customer ID (digits only, no dashes).
                </p>
                <form action={onManualGoogleAdsSource} className="flex flex-col gap-2">
                  <input
                    type="text"
                    name="customerId"
                    required
                    placeholder="e.g. 9244948541"
                    autoComplete="off"
                    className="rounded-md border border-[var(--glass-border)] bg-[var(--glass-surface)] px-2.5 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring/50"
                  />
                  <input
                    type="text"
                    name="label"
                    placeholder="Account label (optional)"
                    autoComplete="off"
                    className="rounded-md border border-[var(--glass-border)] bg-[var(--glass-surface)] px-2.5 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring/50"
                  />
                  <Button type="submit" size="sm" variant="outline" className="h-7 text-xs">
                    Save account
                  </Button>
                </form>
              </div>
            )}

          {/* Search Console site picker */}
          {module.id === "search-console" &&
            status === "CONNECTED" &&
            !hasSource &&
            searchConsoleSites && (
              <SearchConsoleSitePicker result={searchConsoleSites} onSelect={onSelectSearchConsoleSite} />
            )}

          {/* GA4 property picker */}
          {module.id === "ga4" &&
            status === "CONNECTED" &&
            !hasSource &&
            ga4Properties && (
              <Ga4PropertyPicker result={ga4Properties} onSelect={onSelectGa4Property} />
            )}
        </div>

        {/* Card footer — actions */}
        <div className="flex items-center gap-2 border-t border-[var(--glass-border)] px-4 py-3 mt-auto">
          {status === "CONNECTED" && onDisconnect ? (
            showDisconnect ? (
              <>
                <span className="text-xs text-muted-foreground">Disconnect?</span>
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setShowDisconnect(false)}>
                  Cancel
                </Button>
                <form action={onDisconnect}>
                  <input type="hidden" name="platform" value={state?.platform ?? ""} />
                  <Button type="submit" size="sm" variant="destructive" className="h-7 text-xs">
                    Disconnect
                  </Button>
                </form>
              </>
            ) : (
              <>
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setShowDisconnect(true)}>
                  Manage
                </Button>
                {module.id === "search-console" &&
                  hasSource &&
                  onSyncSearchConsole && (
                    <form action={onSyncSearchConsole}>
                      <Button type="submit" size="sm" variant="outline" className="h-7 text-xs gap-1.5">
                        <RefreshCw className="size-3" />
                        Sync
                      </Button>
                    </form>
                  )}
                {module.id === "ga4" &&
                  hasSource &&
                  onSyncGa4 && (
                    <form action={onSyncGa4}>
                      <Button type="submit" size="sm" variant="outline" className="h-7 text-xs gap-1.5">
                        <RefreshCw className="size-3" />
                        Sync
                      </Button>
                    </form>
                  )}
                {module.id === "google-ads" &&
                  hasSource &&
                  onSyncGoogleAds && (
                    <form action={onSyncGoogleAds}>
                      <Button type="submit" size="sm" variant="outline" className="h-7 text-xs gap-1.5">
                        <RefreshCw className="size-3" />
                        Sync
                      </Button>
                    </form>
                  )}
              </>
            )
          ) : startOAuthHref && status !== "CONNECTED" && oauthReady ? (
            <Button
              render={<a href={startOAuthHref} />}
              nativeButton={false}
              variant={buttonVariant(status)}
              size="sm"
              className="h-7 text-xs"
            >
              {buttonLabel(status)}
            </Button>
          ) : (
            <Tooltip>
              <TooltipTrigger render={<span className="inline-flex" />}>
                <Button variant={buttonVariant(status)} size="sm" className="h-7 text-xs" disabled>
                  {buttonLabel(status)}
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                {!oauthReady
                  ? "OAuth is not configured — see the setup notice at the top of this page."
                  : "OAuth connection coming soon — platform integration is not yet implemented."}
              </TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>
    </TooltipProvider>
  );
}
