/**
 * Manual Google Ads CSV import — writes parsed campaign and search term rows
 * into MetricSnapshot, creating/reusing a "manual-upload" DataSource.
 *
 * Called by the Server Action on /connect-google. No UI, no parsing — the
 * parser (csv-import.ts) handles CSV text → typed rows; this module handles
 * typed rows → database.
 */
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { ParsedCampaignRow, ParsedKeywordRow, ParsedSearchTermRow } from "./csv-import";

const GOOGLE_ADS_CAMPAIGN_ENTITY_TYPE = "google_ads_campaign";
const GOOGLE_ADS_SEARCH_TERM_ENTITY_TYPE = "google_ads_search_term";
const GOOGLE_ADS_KEYWORD_ENTITY_TYPE = "google_ads_keyword";
const BATCH_SIZE = 100;

function searchTermEntityId(searchTerm: string, campaignId: string, adGroupId: string): string {
  return createHash("sha256").update(`${searchTerm}|${campaignId}|${adGroupId}`).digest("hex");
}

function keywordEntityId(keyword: string, matchType: string, campaignId: string, adGroupId: string): string {
  return createHash("sha256").update(`${keyword}|${matchType}|${campaignId}|${adGroupId}`).digest("hex");
}

export type UploadPeriod = 7 | 30 | 90;

export interface ManualImportResult {
  ok: true;
  campaignRowsImported: number;
  searchTermRowsImported: number;
  keywordRowsImported: number;
  warnings: string[];
}

/**
 * Ensures a manual-upload DataSource exists for Google Ads on the given brand.
 * Creates one if missing; returns the existing one if found.
 */
async function ensureManualDataSource(userId: string, brandId: string, uploadPeriod?: UploadPeriod): Promise<string> {
  const integration = await prisma.integration.findFirst({
    where: { userId, brandId, platform: "GOOGLE_ADS" },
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
        platform: "GOOGLE_ADS",
        label: "Google Ads (manual upload)",
        status: "CONNECTED",
      },
    });
    integrationId = created.id;
  }

  const existing = await prisma.dataSource.findFirst({
    where: { integrationId, externalId: "manual-upload" },
    select: { id: true },
  });

  if (existing) {
    await prisma.dataSource.update({
      where: { id: existing.id },
      data: {
        isActive: true,
        metadata: {
          importSource: "manual_csv",
          lastUploadPeriod: uploadPeriod ?? 30,
          lastUploadDate: new Date().toISOString(),
        },
      },
    });
    return existing.id;
  }

  const ds = await prisma.dataSource.create({
    data: {
      integrationId,
      brandId,
      externalId: "manual-upload",
      label: "Manual Google Ads Upload",
      isActive: true,
      metadata: {
        importSource: "manual_csv",
        lastUploadPeriod: uploadPeriod ?? 30,
        lastUploadDate: new Date().toISOString(),
      },
    },
  });

  return ds.id;
}

export async function importGoogleAdsCsvData(params: {
  userId: string;
  brandId: string;
  campaignRows?: ParsedCampaignRow[];
  searchTermRows?: ParsedSearchTermRow[];
  keywordRows?: ParsedKeywordRow[];
  uploadPeriod?: UploadPeriod;
}): Promise<ManualImportResult> {
  const { userId, brandId, campaignRows, searchTermRows, keywordRows, uploadPeriod } = params;
  const warnings: string[] = [];

  const dataSourceId = await ensureManualDataSource(userId, brandId, uploadPeriod);

  // Validate date span vs selected period
  const allDates = new Set<string>();
  for (const row of campaignRows ?? []) allDates.add(row.date);
  for (const row of searchTermRows ?? []) allDates.add(row.date);
  for (const row of keywordRows ?? []) allDates.add(row.date);
  if (uploadPeriod && allDates.size > 0 && allDates.size < uploadPeriod * 0.5) {
    warnings.push(`Selected ${uploadPeriod}-day period but CSV data contains only ${allDates.size} unique dates.`);
  }

  let campaignRowsImported = 0;
  if (campaignRows && campaignRows.length > 0) {
    for (let i = 0; i < campaignRows.length; i += BATCH_SIZE) {
      const chunk = campaignRows.slice(i, i + BATCH_SIZE);
      await prisma.$transaction(
        chunk.map((row) => {
          const date = new Date(`${row.date}T00:00:00.000Z`);
          const ctr = row.impressions > 0 ? row.clicks / row.impressions : null;
          const cpc = row.clicks > 0 ? row.cost / row.clicks : null;
          const cpa = row.conversions > 0 ? row.cost / row.conversions : null;

          return prisma.metricSnapshot.upsert({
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
              entityName: row.campaignName,
              clicks: row.clicks,
              impressions: row.impressions,
              cost: row.cost,
              conversions: row.conversions,
              ctr,
              cpc,
              cpa,
              metadata: {
                campaignId: row.campaignId,
                campaignName: row.campaignName,
                campaignStatus: row.campaignStatus,
                importSource: "manual_csv",
              },
            },
            update: {
              entityName: row.campaignName,
              clicks: row.clicks,
              impressions: row.impressions,
              cost: row.cost,
              conversions: row.conversions,
              ctr,
              cpc,
              cpa,
              metadata: {
                campaignId: row.campaignId,
                campaignName: row.campaignName,
                campaignStatus: row.campaignStatus,
                importSource: "manual_csv",
              },
            },
          });
        }),
      );
      campaignRowsImported += chunk.length;
    }
    warnings.push(`Imported ${campaignRowsImported} campaign rows.`);
  }

  let searchTermRowsImported = 0;
  if (searchTermRows && searchTermRows.length > 0) {
    for (let i = 0; i < searchTermRows.length; i += BATCH_SIZE) {
      const chunk = searchTermRows.slice(i, i + BATCH_SIZE);
      await prisma.$transaction(
        chunk.map((row) => {
          const date = new Date(`${row.date}T00:00:00.000Z`);
          const entityId = searchTermEntityId(row.searchTerm, row.campaignId, row.adGroupId);
          const ctr = row.impressions > 0 ? row.clicks / row.impressions : null;
          const cpc = row.clicks > 0 ? row.cost / row.clicks : null;
          const cpa = row.conversions > 0 ? row.cost / row.conversions : null;

          return prisma.metricSnapshot.upsert({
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
              entityName: row.searchTerm,
              clicks: row.clicks,
              impressions: row.impressions,
              cost: row.cost,
              conversions: row.conversions,
              ctr,
              cpc,
              cpa,
              metadata: {
                searchTerm: row.searchTerm,
                campaignId: row.campaignId,
                campaignName: row.campaignName,
                adGroupId: row.adGroupId,
                adGroupName: row.adGroupName,
                matchType: row.matchType,
                importSource: "manual_csv",
              },
            },
            update: {
              entityName: row.searchTerm,
              clicks: row.clicks,
              impressions: row.impressions,
              cost: row.cost,
              conversions: row.conversions,
              ctr,
              cpc,
              cpa,
              metadata: {
                searchTerm: row.searchTerm,
                campaignId: row.campaignId,
                campaignName: row.campaignName,
                adGroupId: row.adGroupId,
                adGroupName: row.adGroupName,
                matchType: row.matchType,
                importSource: "manual_csv",
              },
            },
          });
        }),
      );
      searchTermRowsImported += chunk.length;
    }
    warnings.push(`Imported ${searchTermRowsImported} search term rows.`);
  }

  let keywordRowsImported = 0;
  if (keywordRows && keywordRows.length > 0) {
    for (let i = 0; i < keywordRows.length; i += BATCH_SIZE) {
      const chunk = keywordRows.slice(i, i + BATCH_SIZE);
      await prisma.$transaction(
        chunk.map((row) => {
          const date = new Date(`${row.date}T00:00:00.000Z`);
          const entityId = keywordEntityId(row.keyword, row.matchType, row.campaignId, row.adGroupId);
          const ctr = row.impressions > 0 ? row.clicks / row.impressions : null;
          const cpc = row.clicks > 0 ? row.cost / row.clicks : null;
          const cpa = row.conversions > 0 ? row.cost / row.conversions : null;

          return prisma.metricSnapshot.upsert({
            where: {
              dataSourceId_date_entityType_entityId: {
                dataSourceId,
                date,
                entityType: GOOGLE_ADS_KEYWORD_ENTITY_TYPE,
                entityId,
              },
            },
            create: {
              dataSourceId,
              brandId,
              date,
              entityType: GOOGLE_ADS_KEYWORD_ENTITY_TYPE,
              entityId,
              entityName: row.keyword,
              clicks: row.clicks,
              impressions: row.impressions,
              cost: row.cost,
              conversions: row.conversions,
              ctr,
              cpc,
              cpa,
              metadata: {
                keyword: row.keyword,
                campaignId: row.campaignId,
                campaignName: row.campaignName,
                adGroupId: row.adGroupId,
                adGroupName: row.adGroupName,
                matchType: row.matchType,
                qualityScore: row.qualityScore ?? null,
                importSource: "manual_csv",
              },
            },
            update: {
              entityName: row.keyword,
              clicks: row.clicks,
              impressions: row.impressions,
              cost: row.cost,
              conversions: row.conversions,
              ctr,
              cpc,
              cpa,
              metadata: {
                keyword: row.keyword,
                campaignId: row.campaignId,
                campaignName: row.campaignName,
                adGroupId: row.adGroupId,
                adGroupName: row.adGroupName,
                matchType: row.matchType,
                qualityScore: row.qualityScore ?? null,
                importSource: "manual_csv",
              },
            },
          });
        }),
      );
      keywordRowsImported += chunk.length;
    }
    warnings.push(`Imported ${keywordRowsImported} keyword rows.`);
  }

  return { ok: true, campaignRowsImported, searchTermRowsImported, keywordRowsImported, warnings };
}
