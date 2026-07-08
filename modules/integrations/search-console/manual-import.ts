/**
 * Search Console manual CSV import — writes parsed query/page rows into
 * MetricSnapshot, creating/reusing a DataSource for the active brand.
 *
 * Uses the same entity types and ID hashing as the API-based sync so
 * rows are compatible. Re-uploading overlapping dates updates existing rows.
 */
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { ParsedScQueryRow, ParsedScPageRow } from "./csv-import";

const SEARCH_CONSOLE_QUERY_DAY_ENTITY_TYPE = "search_console_query_day";
const SEARCH_CONSOLE_PROPERTY_DAY_ENTITY_TYPE = "search_console_property_day";
const BATCH_SIZE = 50;

function entityIdForQuery(query: string): string {
  return createHash("sha256").update(query).digest("hex");
}

export interface ScManualImportResult {
  ok: true;
  queryRowsImported: number;
  pageRowsImported: number;
}

async function ensureScDataSource(userId: string, brandId: string): Promise<string> {
  const integration = await prisma.integration.findFirst({
    where: { userId, brandId, platform: "GOOGLE_SEARCH_CONSOLE" },
    select: { id: true },
  });

  let integrationId: string;
  if (integration) {
    integrationId = integration.id;
  } else {
    const created = await prisma.integration.create({
      data: {
        userId,
        brandId,
        platform: "GOOGLE_SEARCH_CONSOLE",
        label: "Search Console (manual upload)",
        status: "CONNECTED",
      },
    });
    integrationId = created.id;
  }

  const existing = await prisma.dataSource.findFirst({
    where: { integrationId, brandId, isActive: true },
    select: { id: true },
  });

  if (existing) return existing.id;

  const ds = await prisma.dataSource.create({
    data: {
      integrationId,
      brandId,
      externalId: "manual-upload",
      label: "Search Console (CSV upload)",
      isActive: true,
      metadata: { importSource: "manual_csv", lastUploadDate: new Date().toISOString() },
    },
  });
  return ds.id;
}

export async function importSearchConsoleCsvData(params: {
  userId: string;
  brandId: string;
  queryRows?: ParsedScQueryRow[];
  pageRows?: ParsedScPageRow[];
}): Promise<ScManualImportResult> {
  const { userId, brandId, queryRows, pageRows } = params;
  const dataSourceId = await ensureScDataSource(userId, brandId);

  let queryRowsImported = 0;
  let pageRowsImported = 0;

  if (queryRows && queryRows.length > 0) {
    for (let i = 0; i < queryRows.length; i += BATCH_SIZE) {
      const chunk = queryRows.slice(i, i + BATCH_SIZE);
      await prisma.$transaction(
        chunk.map((row) => {
          const entityId = entityIdForQuery(row.query);
          const date = new Date(`${row.date}T00:00:00.000Z`);
          const data = {
            entityName: row.query,
            clicks: row.clicks,
            impressions: row.impressions,
            ctr: row.ctr,
            averagePosition: row.position,
            metadata: { query: row.query, importSource: "csv" },
          };
          return prisma.metricSnapshot.upsert({
            where: {
              dataSourceId_date_entityType_entityId: {
                dataSourceId, date, entityType: SEARCH_CONSOLE_QUERY_DAY_ENTITY_TYPE, entityId,
              },
            },
            create: { dataSourceId, brandId, date, entityType: SEARCH_CONSOLE_QUERY_DAY_ENTITY_TYPE, entityId, ...data },
            update: data,
          });
        }),
      );
      queryRowsImported += chunk.length;
    }

    // Aggregate daily totals for BrandDailyKpi
    const dailyTotals = new Map<string, { clicks: number; impressions: number }>();
    for (const row of queryRows) {
      const existing = dailyTotals.get(row.date);
      if (existing) {
        existing.clicks += row.clicks;
        existing.impressions += row.impressions;
      } else {
        dailyTotals.set(row.date, { clicks: row.clicks, impressions: row.impressions });
      }
    }

    for (const [dateStr, totals] of dailyTotals) {
      const date = new Date(`${dateStr}T00:00:00.000Z`);
      const entityId = "daily_total";
      const data = {
        entityName: "Daily total",
        clicks: totals.clicks,
        impressions: totals.impressions,
        metadata: { importSource: "csv" },
      };
      await prisma.metricSnapshot.upsert({
        where: {
          dataSourceId_date_entityType_entityId: {
            dataSourceId, date, entityType: SEARCH_CONSOLE_PROPERTY_DAY_ENTITY_TYPE, entityId,
          },
        },
        create: { dataSourceId, brandId, date, entityType: SEARCH_CONSOLE_PROPERTY_DAY_ENTITY_TYPE, entityId, ...data },
        update: data,
      });

      try {
        await prisma.brandDailyKpi.upsert({
          where: { brandId_date_source: { brandId, date, source: "search_console" } },
          create: { brandId, date, source: "search_console", clicks: totals.clicks, impressions: totals.impressions },
          update: { clicks: totals.clicks, impressions: totals.impressions },
        });
      } catch (err) {
        console.warn("[search-console-csv] KPI write failed (non-blocking)", err);
      }
    }
  }

  if (pageRows && pageRows.length > 0) {
    for (let i = 0; i < pageRows.length; i += BATCH_SIZE) {
      const chunk = pageRows.slice(i, i + BATCH_SIZE);
      await prisma.$transaction(
        chunk.map((row) => {
          const entityId = createHash("sha256").update(row.page).digest("hex");
          const date = new Date(`${row.date}T00:00:00.000Z`);
          const data = {
            entityName: row.page,
            clicks: row.clicks,
            impressions: row.impressions,
            ctr: row.ctr,
            averagePosition: row.position,
            metadata: { page: row.page, importSource: "csv" },
          };
          return prisma.metricSnapshot.upsert({
            where: {
              dataSourceId_date_entityType_entityId: {
                dataSourceId, date, entityType: "search_console_page_day", entityId,
              },
            },
            create: { dataSourceId, brandId, date, entityType: "search_console_page_day", entityId, ...data },
            update: data,
          });
        }),
      );
      pageRowsImported += chunk.length;
    }
  }

  await prisma.integration.updateMany({
    where: { userId, brandId, platform: "GOOGLE_SEARCH_CONSOLE" },
    data: { lastSyncedAt: new Date() },
  });

  return { ok: true, queryRowsImported, pageRowsImported };
}
