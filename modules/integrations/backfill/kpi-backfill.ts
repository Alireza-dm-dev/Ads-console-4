/**
 * One-off backfill: populates BrandDailyKpi from existing MetricSnapshot rows.
 *
 * Read-only against external APIs — only reads MetricSnapshot and writes
 * BrandDailyKpi. Idempotent: uses upsert on the (brandId, date, source)
 * unique constraint so re-running is safe.
 *
 * Run via: npx tsx modules/integrations/backfill/kpi-backfill.ts
 */
import { prisma } from "@/lib/prisma";

const GA4_PROPERTY_DAY = "ga4_property_day";
const SEARCH_CONSOLE_QUERY_PAGE = "search_console_query_page";
const GOOGLE_ADS_CAMPAIGN = "google_ads_campaign";

async function backfillGa4(brandId: string): Promise<number> {
  const rows = await prisma.metricSnapshot.findMany({
    where: { brandId, entityType: GA4_PROPERTY_DAY },
    select: { date: true, users: true, sessions: true, engagedSessions: true, conversions: true },
  });

  const byDate = new Map<string, { users: number; sessions: number; engagedSessions: number; conversions: number }>();

  for (const row of rows) {
    const key = row.date.toISOString();
    const existing = byDate.get(key);
    if (existing) {
      // users: non-additive across properties — take max per day
      existing.users = Math.max(existing.users, row.users ?? 0);
      existing.sessions += row.sessions ?? 0;
      existing.engagedSessions += row.engagedSessions ?? 0;
      existing.conversions += row.conversions ?? 0;
    } else {
      byDate.set(key, {
        users: row.users ?? 0,
        sessions: row.sessions ?? 0,
        engagedSessions: row.engagedSessions ?? 0,
        conversions: row.conversions ?? 0,
      });
    }
  }

  let count = 0;
  for (const [dateIso, totals] of byDate) {
    const date = new Date(dateIso);
    await prisma.brandDailyKpi.upsert({
      where: { brandId_date_source: { brandId, date, source: "ga4" } },
      create: {
        brandId,
        date,
        source: "ga4",
        users: totals.users,
        sessions: totals.sessions,
        engagedSessions: totals.engagedSessions,
        conversions: Math.round(totals.conversions),
      },
      update: {
        users: totals.users,
        sessions: totals.sessions,
        engagedSessions: totals.engagedSessions,
        conversions: Math.round(totals.conversions),
      },
    });
    count++;
  }

  return count;
}

async function backfillSearchConsole(brandId: string): Promise<number> {
  const rows = await prisma.metricSnapshot.findMany({
    where: { brandId, entityType: SEARCH_CONSOLE_QUERY_PAGE },
    select: { date: true, clicks: true, impressions: true },
  });

  const byDate = new Map<string, { clicks: number; impressions: number }>();

  for (const row of rows) {
    const key = row.date.toISOString();
    const existing = byDate.get(key);
    if (existing) {
      existing.clicks += row.clicks ?? 0;
      existing.impressions += row.impressions ?? 0;
    } else {
      byDate.set(key, {
        clicks: row.clicks ?? 0,
        impressions: row.impressions ?? 0,
      });
    }
  }

  let count = 0;
  for (const [dateIso, totals] of byDate) {
    const date = new Date(dateIso);
    await prisma.brandDailyKpi.upsert({
      where: { brandId_date_source: { brandId, date, source: "gsc" } },
      create: {
        brandId,
        date,
        source: "gsc",
        clicks: totals.clicks,
        impressions: totals.impressions,
      },
      update: {
        clicks: totals.clicks,
        impressions: totals.impressions,
      },
    });
    count++;
  }

  return count;
}

async function backfillGoogleAds(brandId: string): Promise<number> {
  const rows = await prisma.metricSnapshot.findMany({
    where: { brandId, entityType: GOOGLE_ADS_CAMPAIGN },
    select: { date: true, clicks: true, impressions: true, cost: true, conversions: true },
  });

  const byDate = new Map<string, { clicks: number; impressions: number; cost: number; conversions: number }>();

  for (const row of rows) {
    const key = row.date.toISOString();
    const existing = byDate.get(key);
    if (existing) {
      existing.clicks += row.clicks ?? 0;
      existing.impressions += row.impressions ?? 0;
      existing.cost += row.cost ?? 0;
      existing.conversions += row.conversions ?? 0;
    } else {
      byDate.set(key, {
        clicks: row.clicks ?? 0,
        impressions: row.impressions ?? 0,
        cost: row.cost ?? 0,
        conversions: row.conversions ?? 0,
      });
    }
  }

  let count = 0;
  for (const [dateIso, totals] of byDate) {
    const date = new Date(dateIso);
    await prisma.brandDailyKpi.upsert({
      where: { brandId_date_source: { brandId, date, source: "google_ads" } },
      create: {
        brandId,
        date,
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
    count++;
  }

  return count;
}

async function main() {
  const brands = await prisma.brand.findMany({
    where: { status: "ACTIVE" },
    select: { id: true, name: true },
    orderBy: { createdAt: "asc" },
  });

  console.log(`[kpi-backfill] Found ${brands.length} active brand(s)`);

  for (const brand of brands) {
    const ga4Count = await backfillGa4(brand.id);
    const gscCount = await backfillSearchConsole(brand.id);
    const adsCount = await backfillGoogleAds(brand.id);

    console.log(
      `[kpi-backfill] ${brand.name}: GA4=${ga4Count} days, GSC=${gscCount} days, Ads=${adsCount} days`,
    );
  }

  console.log("[kpi-backfill] Done");
}

main()
  .catch((err) => {
    console.error("[kpi-backfill] Failed:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
