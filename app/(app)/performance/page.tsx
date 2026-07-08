import { prisma } from "@/lib/prisma";
import { getActiveBrandId } from "@/lib/brand";
import { getDashboardMetrics, getGoogleAdsCampaignTableData, getQueryComparisonData, type DashboardPresetRange } from "@/modules/dashboard/actions";
import { dashboardWidgetRegistry } from "@/modules/dashboard";
import { DashboardShell, DashboardWidgetBoard } from "@/modules/dashboard/layouts";
import { PerformanceHeader } from "./performance-header";
import type { WidgetSection } from "@/modules/dashboard";

const sectionOrder: WidgetSection[] = [
  "google-ads-health",
  "ga4-performance",
  "search-console-opportunities",
];

const VALID_RANGES = new Set<DashboardPresetRange>(["last_7_days", "last_30_days", "last_90_days"]);

function parseRange(raw: unknown): DashboardPresetRange {
  if (typeof raw === "string" && VALID_RANGES.has(raw as DashboardPresetRange)) {
    return raw as DashboardPresetRange;
  }
  return "last_7_days";
}

export default async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const range = parseRange(params.range);

  const user = await prisma.user.findFirstOrThrow({ select: { id: true } });
  const brandId = await getActiveBrandId(user.id);
  const brand = await prisma.brand.findFirstOrThrow({ where: { id: brandId }, select: { name: true } });
  const [liveMetricCards, liveTableData, liveComparisonRows] = await Promise.all([
    getDashboardMetrics(brandId, range),
    getGoogleAdsCampaignTableData(brandId, range),
    getQueryComparisonData(brandId, range),
  ]);

  return (
    <DashboardShell>
      <PerformanceHeader selectedRange={range} />
      <DashboardWidgetBoard
        registry={dashboardWidgetRegistry}
        sectionOrder={sectionOrder}
        liveMetricCards={liveMetricCards}
        liveTableData={liveTableData}
        liveComparisonRows={liveComparisonRows}
        brandName={brand.name}
      />
    </DashboardShell>
  );
}
