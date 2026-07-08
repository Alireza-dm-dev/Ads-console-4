/**
 * Targeted backfill: populates search_console_query_day rows for a specific
 * date range. Uses dimensions: ["date", "query"] (no page dimension) so
 * query-level click totals match the GSC Queries tab exactly.
 *
 * Run via: npx tsx -r dotenv/config modules/integrations/backfill/query-day-backfill.ts
 */
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getValidGoogleAccessToken } from "@/modules/integrations/oauth-actions";

const ENTITY_TYPE = "search_console_query_day";
const BATCH_SIZE = 50;
const ROW_LIMIT = 5000;
const MAX_PAGES = 10;

function entityIdForQuery(query: string): string {
  return createHash("sha256").update(query).digest("hex");
}

async function main() {
  const ds = await prisma.dataSource.findFirst({
    where: { externalId: "sc-domain:allbrainsclinic.com", isActive: true },
    select: { id: true, integrationId: true },
  });

  if (!ds) {
    // Try URL-prefix fallback
    const dsFallback = await prisma.dataSource.findFirst({
      where: { isActive: true },
      include: { integration: { select: { platform: true } } },
    });
    console.error("No active SC DataSource found. Active:", dsFallback?.integration?.platform);
    process.exit(1);
  }

  const tokenResult = await getValidGoogleAccessToken(ds.integrationId);
  if (!tokenResult.ok) {
    console.error("Token error:", tokenResult.error);
    process.exit(1);
  }

  // Find the gap: what dates are missing from search_console_query_day?
  const existing = await prisma.metricSnapshot.findMany({
    where: { dataSourceId: ds.id, entityType: ENTITY_TYPE },
    select: { date: true },
    distinct: ["date"],
  });
  const existingDates = new Set(existing.map((r) => r.date.toISOString().slice(0, 10)));

  // Generate all dates for the 90-day lookback window
  const now = new Date();
  const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  const start = new Date(Date.UTC(yesterday.getUTCFullYear(), yesterday.getUTCMonth(), yesterday.getUTCDate() - 89));

  const missingDays: string[] = [];
  let cursor = new Date(start);
  while (cursor <= yesterday) {
    const d = cursor.toISOString().slice(0, 10);
    if (!existingDates.has(d)) missingDays.push(d);
    cursor = new Date(cursor.getTime() + 86_400_000);
  }

  console.log(`[query-day-backfill] ${missingDays.length} missing days to fill (${existingDates.size} already exist)`);
  if (missingDays.length === 0) {
    console.log("[query-day-backfill] Nothing to do");
    return;
  }

  const { accessToken } = tokenResult;
  const siteUrl = "sc-domain:allbrainsclinic.com";
  const encodedSiteUrl = encodeURIComponent(siteUrl);
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodedSiteUrl}/searchAnalytics/query`;
  const brandId = "brnd3c6134f472d296339b114";
  const dataSourceId = ds.id;

  let totalRows = 0;

  for (const day of missingDays) {
    const allRows: { query: string; clicks: number; impressions: number; ctr: number | null; position: number | null }[] = [];
    let startRow = 0;

    for (let page = 0; page < MAX_PAGES; page++) {
      let resp: Response;
      try {
        resp = await fetch(url, {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({ startDate: day, endDate: day, type: "web", dimensions: ["date", "query"], rowLimit: ROW_LIMIT, startRow }),
        });
      } catch {
        console.error(`[query-day-backfill] Fetch failed for ${day}`);
        break;
      }

      if (!resp.ok) {
        console.error(`[query-day-backfill] API error day=${day} status=${resp.status}`);
        break;
      }

      const data = (await resp.json()) as { rows?: { keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number }[] };
      const rows = data.rows ?? [];

      for (const row of rows) {
        if (!row.keys || row.keys.length < 2) continue;
        allRows.push({
          query: row.keys[1],
          clicks: Math.round(row.clicks ?? 0),
          impressions: Math.round(row.impressions ?? 0),
          ctr: row.ctr ?? null,
          position: row.position ?? null,
        });
      }

      if (rows.length < ROW_LIMIT) break;
      startRow += rows.length;
    }

    for (let i = 0; i < allRows.length; i += BATCH_SIZE) {
      const chunk = allRows.slice(i, i + BATCH_SIZE);
      await prisma.$transaction(
        chunk.map((row) => {
          const entityId = entityIdForQuery(row.query);
          const date = new Date(`${day}T00:00:00.000Z`);
          return prisma.metricSnapshot.upsert({
            where: { dataSourceId_date_entityType_entityId: { dataSourceId, date, entityType: ENTITY_TYPE, entityId } },
            create: { dataSourceId, brandId, date, entityType: ENTITY_TYPE, entityId, entityName: row.query, clicks: row.clicks, impressions: row.impressions, ctr: row.ctr, averagePosition: row.position, metadata: { query: row.query } },
            update: { entityName: row.query, clicks: row.clicks, impressions: row.impressions, ctr: row.ctr, averagePosition: row.position },
          });
        }),
      );
    }

    totalRows += allRows.length;
    process.stdout.write(".");
  }

  console.log(`\n[query-day-backfill] Done. ${totalRows} rows synced for ${missingDays.length} days`);
}

main()
  .catch((err) => { console.error("[query-day-backfill] Fatal:", err); process.exit(1); })
  .finally(() => prisma.$disconnect());
