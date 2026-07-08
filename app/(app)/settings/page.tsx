import { Settings, Info, FolderOpen } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { integrationRegistry } from "@/config/integrations";
import { getIntegrationConnectionStates, getDataSourcesForIntegration } from "@/modules/integrations/actions";
import { PLATFORM_ID_MAP } from "@/modules/integrations/types";
import { IntegrationStatusCard } from "@/modules/integrations/components/integration-status-card";
import type { DataSourceSummary, IntegrationConnectionState } from "@/modules/integrations/types";
import { createBrandAction, renameBrandAction, archiveBrandAction } from "@/app/(app)/brand-actions";
import { getBrandsForUser, getActiveBrandId } from "@/lib/brand";
import { prisma } from "@/lib/prisma";
import type { BrandSummary } from "@/lib/brand";

export default async function SettingsPage() {
  let connectionStates: IntegrationConnectionState[] = [];
  let brands: BrandSummary[] = [];
  let activeBrandId = "";
  let dbUnavailable = false;

  try {
    connectionStates = await getIntegrationConnectionStates();
    const user = await prisma.user.findFirstOrThrow();
    [brands, activeBrandId] = await Promise.all([
      getBrandsForUser(user.id),
      getActiveBrandId(user.id),
    ]);
  } catch {
    dbUnavailable = true;
  }

  const stateByPlatform = new Map(connectionStates.map((s) => [s.platform, s]));

  // Load data sources for each connected integration in parallel.
  // Failures on individual integrations are silenced — the card renders
  // without a source label rather than crashing the whole page.
  const dataSourcesByPlatform = new Map<string, DataSourceSummary[]>();

  if (!dbUnavailable) {
    await Promise.all(
      integrationRegistry.map(async (module) => {
        const platform = PLATFORM_ID_MAP[module.id];
        const state = stateByPlatform.get(platform);
        if (!state) return;
        try {
          const sources = await getDataSourcesForIntegration(state.id);
          dataSourcesByPlatform.set(platform, sources);
        } catch {
          // leave this platform's sources empty — card renders normally
        }
      }),
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      {/* Page header */}
      <div className="flex items-start gap-4">
        <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Settings className="size-6" />
        </div>
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
          <p className="max-w-2xl text-muted-foreground">
            Manage your connections, preferences, and account details in one place.
          </p>
        </div>
      </div>

      {/* Projects section */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <FolderOpen className="size-4 shrink-0 text-muted-foreground" />
          <div>
            <h2 className="text-base font-semibold">Projects</h2>
            <p className="text-sm text-muted-foreground">
              Each project has its own integrations, dashboard, rules, and insights.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          {brands.length > 0 && (
            <div className="flex flex-col gap-2">
              {brands.map((b) => (
                <div
                  key={b.id}
                  className="flex flex-col gap-2 rounded-md border border-border bg-muted/30 px-3 py-2.5"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-muted-foreground">{b.slug}</span>
                    {b.id === activeBrandId && (
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <form action={renameBrandAction} className="flex flex-1 gap-2">
                      <input type="hidden" name="brandId" value={b.id} />
                      <input
                        type="text"
                        name="name"
                        defaultValue={b.name}
                        required
                        maxLength={80}
                        className="flex-1 rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                      />
                      <button
                        type="submit"
                        className="rounded-md border border-border bg-muted px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted/60"
                      >
                        Rename
                      </button>
                    </form>
                    {b.id !== activeBrandId && (
                      <form action={archiveBrandAction}>
                        <input type="hidden" name="brandId" value={b.id} />
                        <button
                          type="submit"
                          className="rounded-md border border-border bg-muted px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:border-destructive/50 hover:bg-destructive/5 hover:text-destructive"
                        >
                          Archive
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <form action={createBrandAction} className="flex gap-2">
            <input
              type="text"
              name="name"
              placeholder="Project name"
              required
              maxLength={80}
              className="flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <button
              type="submit"
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Create project
            </button>
          </form>
        </div>
      </section>

      {/* DB seed warning */}
      {dbUnavailable && (
        <Card className="border-amber-500/30 bg-amber-500/5">
          <CardContent className="flex items-start gap-3 pt-4 text-sm text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0 text-amber-500" />
            <span>
              Could not reach the database. Run{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-xs">npx prisma db seed</code> to
              initialise demo data, then reload this page. All platforms are shown as Not connected
              in the meantime.
            </span>
          </CardContent>
        </Card>
      )}

      {/* Google connections section */}
      <section className="flex flex-col gap-4">
        <div>
          <h2 className="text-base font-semibold">Google connections</h2>
          <p className="text-sm text-muted-foreground">
            Connection status for each Google platform. Use the{" "}
            <span className="font-medium text-foreground">Connect Google</span> page to set up new
            connections once the OAuth route is available.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {integrationRegistry.map((module) => {
            const platform = PLATFORM_ID_MAP[module.id];
            const state = stateByPlatform.get(platform) ?? null;
            const dataSources = dataSourcesByPlatform.get(platform) ?? [];
            return (
              <IntegrationStatusCard
                key={module.id}
                module={module}
                state={state}
                dataSources={dataSources}
              />
            );
          })}
        </div>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Info className="size-4 shrink-0 text-muted-foreground" />
              <CardTitle className="text-sm font-medium">OAuth not active yet</CardTitle>
            </div>
            <CardDescription>
              Connect, Reconnect, and Manage buttons are disabled while the Google OAuth route is
              being implemented. No tokens or credentials are shown on this page.
            </CardDescription>
          </CardHeader>
        </Card>
      </section>
    </div>
  );
}
