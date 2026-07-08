import { prisma } from "@/lib/prisma";
import { getActiveBrandId } from "@/lib/brand";
import { getDashboardMetrics, getGoogleAdsCampaignTableData, getQueryComparisonData, getSourceMediumData, type DashboardPresetRange } from "@/modules/dashboard/actions";
import { generateDashboardInsights } from "@/modules/dashboard/insights/insight-engine";
import { dashboardWidgetRegistry } from "@/modules/dashboard";
import { DashboardHeader, DashboardShell, DashboardWidgetBoard } from "@/modules/dashboard/layouts";
import { SourceMediumWidget } from "@/modules/dashboard/widgets/source-medium-widget";
import type { InsightPromptCardData } from "@/modules/dashboard/mock-data";
import type { WidgetSection } from "@/modules/dashboard";

const sectionOrder: WidgetSection[] = [
  "first-glance",
  "ai-insights",
  "paid-vs-organic",
];

const VALID_RANGES = new Set<DashboardPresetRange>(["yesterday", "last_7_days", "last_30_days", "last_90_days"]);

function parseRange(raw: unknown): DashboardPresetRange {
  if (typeof raw === "string" && VALID_RANGES.has(raw as DashboardPresetRange)) {
    return raw as DashboardPresetRange;
  }
  return "last_7_days";
}

async function safeGenerateInsights(brandId: string): Promise<InsightPromptCardData[]> {
  try {
    return await generateDashboardInsights(brandId);
  } catch (error) {
    console.error("[dashboard] Insight generation failed, rendering without insights:", error);
    return [];
  }
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const range = parseRange(params.range);

  const user = await prisma.user.findFirst({ select: { id: true } });
  if (!user) {
    throw new Error(
      "No user found. Ensure the database is seeded (`npx prisma db seed`).",
    );
  }
  const brandId = await getActiveBrandId(user.id);
  const brand = await prisma.brand.findFirst({ where: { id: brandId }, select: { name: true } });
  const brandName = brand?.name ?? "Dashboard";

  const [liveMetricCards, liveTableData, liveComparisonRows, sourceMediumData, liveInsightCards] = await Promise.all([
    getDashboardMetrics(brandId, range),
    getGoogleAdsCampaignTableData(brandId, range),
    getQueryComparisonData(brandId, range),
    getSourceMediumData(brandId, range),
    safeGenerateInsights(brandId),
  ]);

  return (
    <DashboardShell>
      <DashboardHeader selectedRange={range} />
      <DashboardWidgetBoard
        registry={dashboardWidgetRegistry}
        sectionOrder={sectionOrder}
        liveMetricCards={liveMetricCards}
        liveTableData={liveTableData}
        liveComparisonRows={liveComparisonRows}
        liveInsightCards={liveInsightCards}
        brandName={brandName}
      />
      <SourceMediumWidget data={sourceMediumData} />
    </DashboardShell>
  );
}
