/**
 * One-time full backfill: calls the live GA4, Search Console, and Google Ads
 * sync functions with a 90-day lookback to populate MetricSnapshot (and
 * BrandDailyKpi) history for all active brands.
 *
 * Manual-run only — not wired into cron or any automatic trigger.
 * Idempotent: all sync functions upsert, so re-running overwrites existing
 * rows without creating duplicates. Never deletes data.
 *
 * Run via: npx tsx -r dotenv/config modules/integrations/backfill/full-backfill.ts
 */
import { prisma } from "@/lib/prisma";
import { syncGa4Metrics } from "@/modules/integrations/ga4";
import { syncSearchConsoleMetrics } from "@/modules/integrations/search-console";
import { syncGoogleAdsMetrics } from "@/modules/integrations/google-ads";

const LOOKBACK_DAYS = 90 as const;

interface PlatformResult {
  ok: boolean;
  syncedCount?: number;
  error?: string;
}

async function runFullBackfill(brandId: string, brandName: string): Promise<void> {
  console.log(`[full-backfill] Starting ${brandName} (${brandId}) — ${LOOKBACK_DAYS} days`);

  // GA4
  console.log(`[full-backfill]   GA4 sync...`);
  let ga4: PlatformResult;
  try {
    const result = await syncGa4Metrics({ brandId, lookbackDays: LOOKBACK_DAYS });
    ga4 = result.ok
      ? { ok: true, syncedCount: result.syncedCount }
      : { ok: false, error: result.error };
  } catch (err) {
    ga4 = { ok: false, error: `unexpected: ${err}` };
  }
  console.log(`[full-backfill]   GA4: ${ga4.ok ? `${ga4.syncedCount} rows` : `FAILED (${ga4.error})`}`);

  // Search Console
  console.log(`[full-backfill]   Search Console sync...`);
  let gsc: PlatformResult;
  try {
    const result = await syncSearchConsoleMetrics({ brandId, lookbackDays: LOOKBACK_DAYS });
    gsc = result.ok
      ? { ok: true, syncedCount: result.syncedCount }
      : { ok: false, error: result.error };
  } catch (err) {
    gsc = { ok: false, error: `unexpected: ${err}` };
  }
  console.log(`[full-backfill]   GSC: ${gsc.ok ? `${gsc.syncedCount} rows` : `FAILED (${gsc.error})`}`);

  // Google Ads
  console.log(`[full-backfill]   Google Ads sync...`);
  let ads: PlatformResult;
  try {
    const result = await syncGoogleAdsMetrics({ brandId, lookbackDays: LOOKBACK_DAYS });
    ads = result.ok
      ? { ok: true, syncedCount: result.syncedCount }
      : { ok: false, error: result.error };
  } catch (err) {
    ads = { ok: false, error: `unexpected: ${err}` };
  }
  console.log(`[full-backfill]   Ads: ${ads.ok ? `${ads.syncedCount} rows` : `FAILED (${ads.error})`}`);

  console.log(
    `[full-backfill] Finished ${brandName}: GA4=${ga4.ok ? "ok" : "fail"}, GSC=${gsc.ok ? "ok" : "fail"}, Ads=${ads.ok ? "ok" : "fail"}`,
  );
}

async function main() {
  console.log("BACKFILL STARTED");
  console.log(`[full-backfill] Lookback: ${LOOKBACK_DAYS} days`);

  const brands = await prisma.brand.findMany({
    where: { status: "ACTIVE" },
    select: { id: true, name: true },
    orderBy: { createdAt: "asc" },
  });

  console.log(`[full-backfill] Found ${brands.length} active brand(s)`);

  for (const brand of brands) {
    await runFullBackfill(brand.id, brand.name);
  }

  console.log("BACKFILL COMPLETED");
}

main()
  .catch((err) => {
    console.error("[full-backfill] Fatal error:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
