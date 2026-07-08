"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import type { CampaignContextData } from "./types";

const MAX_TEXT = 500;
const MAX_NOTES = 2000;

function trimOrNull(value: string | undefined | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export async function getCampaignContexts(
  brandId: string,
): Promise<Map<string, CampaignContextData>> {
  const rows = await prisma.campaignContext.findMany({
    where: { brandId },
  });
  const map = new Map<string, CampaignContextData>();
  for (const r of rows) {
    map.set(r.campaignId, {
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
  return map;
}

export async function upsertCampaignContext(data: {
  brandId: string;
  campaignId: string;
  campaignName: string;
  purpose?: string | null;
  targetAudience?: string | null;
  targetOffer?: string | null;
  targetLocation?: string | null;
  conversionGoal?: string | null;
  acceptableCpa?: number | null;
  notes?: string | null;
}): Promise<{ success: boolean; error?: string }> {
  if (!data.campaignId || !data.campaignName) {
    return { success: false, error: "campaignId and campaignName are required." };
  }
  if (data.acceptableCpa != null && (data.acceptableCpa < 0 || isNaN(data.acceptableCpa))) {
    return { success: false, error: "Acceptable CPA must be a non-negative number." };
  }

  const purpose = trimOrNull(data.purpose);
  const targetAudience = trimOrNull(data.targetAudience);
  const targetOffer = trimOrNull(data.targetOffer);
  const targetLocation = trimOrNull(data.targetLocation);
  const conversionGoal = trimOrNull(data.conversionGoal);
  const notes = trimOrNull(data.notes);

  if (purpose && purpose.length > MAX_TEXT) return { success: false, error: `Purpose exceeds ${MAX_TEXT} characters.` };
  if (targetAudience && targetAudience.length > MAX_TEXT) return { success: false, error: `Target audience exceeds ${MAX_TEXT} characters.` };
  if (targetOffer && targetOffer.length > MAX_TEXT) return { success: false, error: `Target offer exceeds ${MAX_TEXT} characters.` };
  if (targetLocation && targetLocation.length > MAX_TEXT) return { success: false, error: `Target location exceeds ${MAX_TEXT} characters.` };
  if (conversionGoal && conversionGoal.length > MAX_TEXT) return { success: false, error: `Conversion goal exceeds ${MAX_TEXT} characters.` };
  if (notes && notes.length > MAX_NOTES) return { success: false, error: `Notes exceeds ${MAX_NOTES} characters.` };

  const payload = {
    campaignName: data.campaignName,
    purpose,
    targetAudience,
    targetOffer,
    targetLocation,
    conversionGoal,
    acceptableCpa: data.acceptableCpa ?? null,
    notes,
  };

  await prisma.campaignContext.upsert({
    where: {
      brandId_campaignId: {
        brandId: data.brandId,
        campaignId: data.campaignId,
      },
    },
    create: { brandId: data.brandId, campaignId: data.campaignId, ...payload },
    update: payload,
  });

  revalidatePath("/campaign-optimizer");
  return { success: true };
}

export async function deleteCampaignContext(
  brandId: string,
  campaignId: string,
): Promise<{ success: boolean }> {
  await prisma.campaignContext.deleteMany({
    where: { brandId, campaignId },
  });
  revalidatePath("/campaign-optimizer");
  return { success: true };
}
