import { prisma } from "@/lib/prisma";
import { buildCampaignOptimizerResult } from "./engine";
import type {
  AggregatedKeyword,
  AggregatedSearchTerm,
  CampaignContextData,
  CampaignOptimizerResult,
  CampaignTotals,
  OptimizerDateRange,
} from "./types";

const ENTITY_TYPE_CAMPAIGN = "google_ads_campaign";
const ENTITY_TYPE_SEARCH_TERM = "google_ads_search_term";
const ENTITY_TYPE_KEYWORD = "google_ads_keyword";

// ---------------------------------------------------------------------------
// Metadata helpers — defensive extraction from unknown JSON
// ---------------------------------------------------------------------------

function metaString(meta: unknown, key: string): string | null {
  if (typeof meta !== "object" || meta === null || Array.isArray(meta)) return null;
  const val = (meta as Record<string, unknown>)[key];
  return typeof val === "string" && val !== "" ? val : null;
}

function metaNumber(meta: unknown, key: string): number | null {
  if (typeof meta !== "object" || meta === null || Array.isArray(meta)) return null;
  const val = (meta as Record<string, unknown>)[key];
  if (typeof val === "number" && !isNaN(val)) return val;
  return null;
}

// ---------------------------------------------------------------------------
// Date range
// ---------------------------------------------------------------------------

function buildDateRange(range: OptimizerDateRange): { start: Date; end: Date; startIso: string; endIso: string } {
  const days = range === "7" ? 7 : range === "30" ? 30 : 90;
  const now = new Date();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate() - (days - 1)));
  return {
    start,
    end,
    startIso: start.toISOString().slice(0, 10),
    endIso: end.toISOString().slice(0, 10),
  };
}

// ---------------------------------------------------------------------------
// Aggregation helpers
// ---------------------------------------------------------------------------

function safeCtr(clicks: number, impressions: number): number {
  return impressions > 0 ? clicks / impressions : 0;
}

function safeCpc(cost: number, clicks: number): number {
  return clicks > 0 ? cost / clicks : 0;
}

function safeCpa(cost: number, conversions: number): number | null {
  return conversions > 0 ? cost / conversions : null;
}

interface RawSnapshot {
  date: Date;
  entityId: string;
  entityName: string | null;
  entityType: string;
  clicks: number | null;
  impressions: number | null;
  cost: number | null;
  conversions: number | null;
  metadata: unknown;
}

// ---------------------------------------------------------------------------
// Main query & aggregation
// ---------------------------------------------------------------------------

export async function getCampaignOptimizerData(
  brandId: string,
  range: OptimizerDateRange,
): Promise<CampaignOptimizerResult> {
  const { start, end, startIso, endIso } = buildDateRange(range);

  const contextRows = await prisma.campaignContext.findMany({ where: { brandId } });
  const contexts = new Map<string, CampaignContextData>();
  for (const r of contextRows) {
    contexts.set(r.campaignId, {
      id: r.id,
      campaignId: r.campaignId,
      campaignName: r.campaignName,
      purpose: r.purpose,
      targetAudience: r.targetAudience,
      targetOffer: r.targetOffer,
      targetLocation: r.targetLocation,
      conversionGoal: r.conversionGoal,
      acceptableCpa: r.acceptableCpa,
      notes: r.notes,
    });
  }

  const snapshots: RawSnapshot[] = await prisma.metricSnapshot.findMany({
    where: {
      brandId,
      date: { gte: start, lte: end },
      entityType: {
        in: [ENTITY_TYPE_CAMPAIGN, ENTITY_TYPE_SEARCH_TERM, ENTITY_TYPE_KEYWORD],
      },
    },
    select: {
      date: true,
      entityId: true,
      entityName: true,
      entityType: true,
      clicks: true,
      impressions: true,
      cost: true,
      conversions: true,
      metadata: true,
    },
  });

  const campaignAccum = new Map<string, {
    campaignId: string;
    campaignName: string;
    clicks: number;
    impressions: number;
    cost: number;
    conversions: number;
    days: Set<string>;
  }>();

  const searchTermAccum = new Map<string, {
    searchTerm: string;
    campaignId: string;
    campaignName: string;
    adGroupId: string;
    adGroupName: string;
    matchType: string;
    clicks: number;
    impressions: number;
    cost: number;
    conversions: number;
    days: Set<string>;
  }>();

  const keywordAccum = new Map<string, {
    keyword: string;
    matchType: string;
    campaignId: string;
    campaignName: string;
    adGroupId: string;
    adGroupName: string;
    clicks: number;
    impressions: number;
    cost: number;
    conversions: number;
    qualityScore: number | null;
    qualityScoreCount: number;
    qualityScoreSum: number;
    days: Set<string>;
  }>();

  for (const snap of snapshots) {
    const meta = snap.metadata;
    const dateKey = snap.date.toISOString().slice(0, 10);

    if (snap.entityType === ENTITY_TYPE_CAMPAIGN) {
      const campaignId = metaString(meta, "campaignId") ?? snap.entityId;
      if (!campaignId) continue;
      const campaignName = metaString(meta, "campaignName") ?? snap.entityName ?? `Campaign ${campaignId}`;

      const existing = campaignAccum.get(campaignId);
      if (existing) {
        existing.clicks += snap.clicks ?? 0;
        existing.impressions += snap.impressions ?? 0;
        existing.cost += snap.cost ?? 0;
        existing.conversions += snap.conversions ?? 0;
        existing.days.add(dateKey);
        if (campaignName !== `Campaign ${campaignId}`) {
          existing.campaignName = campaignName;
        }
      } else {
        campaignAccum.set(campaignId, {
          campaignId,
          campaignName,
          clicks: snap.clicks ?? 0,
          impressions: snap.impressions ?? 0,
          cost: snap.cost ?? 0,
          conversions: snap.conversions ?? 0,
          days: new Set([dateKey]),
        });
      }
    } else if (snap.entityType === ENTITY_TYPE_SEARCH_TERM) {
      const campaignId = metaString(meta, "campaignId");
      if (!campaignId) continue;
      const campaignName = metaString(meta, "campaignName") ?? `Campaign ${campaignId}`;
      const adGroupId = metaString(meta, "adGroupId") ?? "unknown";
      const adGroupName = metaString(meta, "adGroupName") ?? `Ad Group ${adGroupId}`;
      const searchTerm = metaString(meta, "searchTerm") ?? snap.entityName ?? "";
      if (!searchTerm) continue;
      const matchType = metaString(meta, "matchType") ?? "—";

      const key = `${campaignId}|${adGroupId}|${searchTerm.toLowerCase()}`;
      const existing = searchTermAccum.get(key);
      if (existing) {
        existing.clicks += snap.clicks ?? 0;
        existing.impressions += snap.impressions ?? 0;
        existing.cost += snap.cost ?? 0;
        existing.conversions += snap.conversions ?? 0;
        existing.days.add(dateKey);
      } else {
        searchTermAccum.set(key, {
          searchTerm,
          campaignId,
          campaignName,
          adGroupId,
          adGroupName,
          matchType,
          clicks: snap.clicks ?? 0,
          impressions: snap.impressions ?? 0,
          cost: snap.cost ?? 0,
          conversions: snap.conversions ?? 0,
          days: new Set([dateKey]),
        });
      }
    } else if (snap.entityType === ENTITY_TYPE_KEYWORD) {
      const campaignId = metaString(meta, "campaignId");
      if (!campaignId) continue;
      const campaignName = metaString(meta, "campaignName") ?? `Campaign ${campaignId}`;
      const adGroupId = metaString(meta, "adGroupId") ?? "unknown";
      const adGroupName = metaString(meta, "adGroupName") ?? `Ad Group ${adGroupId}`;
      const keyword = metaString(meta, "keyword") ?? snap.entityName ?? "";
      if (!keyword) continue;
      const matchType = metaString(meta, "matchType") ?? "—";
      const qs = metaNumber(meta, "qualityScore");

      const key = `${campaignId}|${adGroupId}|${keyword.toLowerCase()}|${matchType.toLowerCase()}`;
      const existing = keywordAccum.get(key);
      if (existing) {
        existing.clicks += snap.clicks ?? 0;
        existing.impressions += snap.impressions ?? 0;
        existing.cost += snap.cost ?? 0;
        existing.conversions += snap.conversions ?? 0;
        existing.days.add(dateKey);
        if (qs !== null) {
          existing.qualityScoreSum += qs;
          existing.qualityScoreCount += 1;
        }
      } else {
        keywordAccum.set(key, {
          keyword,
          matchType,
          campaignId,
          campaignName,
          adGroupId,
          adGroupName,
          clicks: snap.clicks ?? 0,
          impressions: snap.impressions ?? 0,
          cost: snap.cost ?? 0,
          conversions: snap.conversions ?? 0,
          qualityScore: null,
          qualityScoreSum: qs ?? 0,
          qualityScoreCount: qs !== null ? 1 : 0,
          days: new Set([dateKey]),
        });
      }
    }
  }

  const campaignTotals: CampaignTotals[] = [];
  for (const c of campaignAccum.values()) {
    campaignTotals.push({
      campaignId: c.campaignId,
      campaignName: c.campaignName,
      clicks: c.clicks,
      impressions: c.impressions,
      cost: c.cost,
      conversions: c.conversions,
      ctr: safeCtr(c.clicks, c.impressions),
      cpc: safeCpc(c.cost, c.clicks),
      cpa: safeCpa(c.cost, c.conversions),
    });
  }

  const searchTerms: AggregatedSearchTerm[] = [];
  for (const s of searchTermAccum.values()) {
    searchTerms.push({
      searchTerm: s.searchTerm,
      campaignId: s.campaignId,
      campaignName: s.campaignName,
      adGroupId: s.adGroupId,
      adGroupName: s.adGroupName,
      matchType: s.matchType,
      clicks: s.clicks,
      impressions: s.impressions,
      cost: s.cost,
      conversions: s.conversions,
      ctr: safeCtr(s.clicks, s.impressions),
      cpc: safeCpc(s.cost, s.clicks),
      cpa: safeCpa(s.cost, s.conversions),
      dayCount: s.days.size,
    });
  }

  const keywords: AggregatedKeyword[] = [];
  for (const k of keywordAccum.values()) {
    const avgQs = k.qualityScoreCount > 0
      ? Math.round((k.qualityScoreSum / k.qualityScoreCount) * 10) / 10
      : null;
    keywords.push({
      keyword: k.keyword,
      matchType: k.matchType,
      campaignId: k.campaignId,
      campaignName: k.campaignName,
      adGroupId: k.adGroupId,
      adGroupName: k.adGroupName,
      clicks: k.clicks,
      impressions: k.impressions,
      cost: k.cost,
      conversions: k.conversions,
      ctr: safeCtr(k.clicks, k.impressions),
      cpc: safeCpc(k.cost, k.clicks),
      cpa: safeCpa(k.cost, k.conversions),
      qualityScore: avgQs,
      dayCount: k.days.size,
    });
  }

  return buildCampaignOptimizerResult({
    searchTerms,
    keywords,
    campaignTotals,
    contexts,
    dateRange: { start: startIso, end: endIso },
    dataPointCount: snapshots.length,
  });
}
