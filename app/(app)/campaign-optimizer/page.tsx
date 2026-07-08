import { prisma } from "@/lib/prisma";
import { getActiveBrandId } from "@/lib/brand";
import { getCampaignOptimizerData } from "@/modules/campaign-optimizer/actions";
import { CampaignOptimizerView } from "@/modules/campaign-optimizer/components/campaign-optimizer-view";
import type { OptimizerDateRange } from "@/modules/campaign-optimizer/types";

const VALID_RANGES = new Set<OptimizerDateRange>(["7", "30", "90"]);

function parseRange(raw: string | string[] | undefined): OptimizerDateRange {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val && VALID_RANGES.has(val as OptimizerDateRange)) return val as OptimizerDateRange;
  return "30";
}

export default async function CampaignOptimizerPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const range = parseRange(params.range);

  const user = await prisma.user.findFirstOrThrow({ select: { id: true } });
  const brandId = await getActiveBrandId(user.id);
  const result = await getCampaignOptimizerData(brandId, range);

  return <CampaignOptimizerView result={result} currentRange={range} brandId={brandId} />;
}
