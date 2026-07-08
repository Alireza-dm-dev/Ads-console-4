import {
  mockGa4Tables,
  mockGoogleAdsHealthTables,
  mockInsightCards,
  mockMetricCards,
  mockSearchConsoleTables,
} from "../mock-data";
import type { DataTableData, InsightPromptCardData, MetricCardData, QueryComparisonRow } from "../mock-data";
import type { DashboardWidgetConfig } from "../types";
import { EmptyState } from "./empty-state";
import { Ga4TableWidget } from "./ga4-table-widget";
import { HealthTableWidget } from "./health-table-widget";
import { InsightCard } from "./insight-card";
import { MetricCard } from "./metric-card";
import { OpportunityTableWidget } from "./opportunity-table-widget";
import { QueryComparisonPreview } from "./query-comparison-preview";

/**
 * Resolves a `DashboardWidgetConfig` to its rendered content.
 *
 * This is the one place that knows how a `type` maps to a component and a
 * `mockDataKey` maps to data — every section just hands it widgets from the
 * registry. Swapping the mock lookups below for real queries (keyed the same
 * way) is the only change needed to move from mock to live data; the section
 * layout, filtering, and ordering all stay exactly as they are.
 */
export function WidgetRenderer({
  widget,
  liveMetricCards,
  liveTableData,
  liveComparisonRows,
  liveInsightCards,
  brandName,
}: {
  widget: DashboardWidgetConfig;
  liveMetricCards?: Record<string, MetricCardData>;
  liveTableData?: Record<string, DataTableData>;
  liveComparisonRows?: QueryComparisonRow[];
  liveInsightCards?: InsightPromptCardData[];
  brandName?: string;
}) {
  switch (widget.type) {
    case "section_header":
      return (
        <header className="flex flex-col gap-1 pb-1">
          <h2 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">{widget.title}</h2>
          <p className="max-w-3xl text-sm text-muted-foreground">{widget.description}</p>
        </header>
      );

    case "metric_card": {
      const key = widget.mockDataKey;
      if (!key) return <MissingMockData widget={widget} />;

      // No live map at all → layout preview / demo mode (liveMetricCards not yet fetched)
      if (liveMetricCards === undefined) {
        const mock = mockMetricCards[key];
        if (!mock) return <MissingMockData widget={widget} />;
        return <MetricCard data={{ ...mock, title: widget.title }} dataStatus="demo" />;
      }

      // Live map provided and this key has synced data → show real value
      const live = liveMetricCards[key];
      if (live) return <MetricCard data={{ ...live, title: widget.title }} dataStatus="live" />;

      // Live map provided but no synced rows for this card → no-data placeholder
      const mock = mockMetricCards[key];
      if (!mock) return <MissingMockData widget={widget} />;
      const noData: MetricCardData = {
        ...mock,
        title: widget.title,
        value: "—",
        change: "—",
        trend: "neutral",
        helperLabel: "No synced data for this project",
      };
      return <MetricCard data={noData} dataStatus="no-data" />;
    }

    case "insight_card": {
      if (liveInsightCards && liveInsightCards.length > 0) {
        const idx = (widget.order ?? 1) - 1;
        const liveCard = liveInsightCards[idx];
        if (liveCard) return <InsightCard data={liveCard} />;
        return null;
      }
      const data = widget.mockDataKey ? mockInsightCards[widget.mockDataKey] : undefined;
      return data ? <InsightCard data={data} /> : <MissingMockData widget={widget} />;
    }

    case "table": {
      const key = widget.mockDataKey;
      // Live table data takes precedence when provided for this key.
      const liveData = key && liveTableData ? liveTableData[key] : undefined;
      const data = liveData ?? (key
        ? (mockGoogleAdsHealthTables[key] ??
          mockGa4Tables[key] ??
          mockSearchConsoleTables[key])
        : undefined);
      if (!data) return <MissingMockData widget={widget} />;
      if (widget.source === "Search Console") {
        return <OpportunityTableWidget title={widget.title} description={widget.description} data={data} />;
      }
      if (widget.source === "GA4") {
        return <Ga4TableWidget title={widget.title} description={widget.description} data={data} />;
      }
      return <HealthTableWidget title={widget.title} description={widget.description} data={data} />;
    }

    case "comparison_table": {
      if (!liveComparisonRows || liveComparisonRows.length === 0) {
        return <EmptyState message="No live query comparison data for this range yet. Connect and sync Google Ads and Search Console, then choose a range with data." />;
      }
      return <QueryComparisonPreview title={widget.title} description={widget.description} rows={liveComparisonRows} brandName={brandName} />;
    }

    case "chart_placeholder":
      return <EmptyState message={`"${widget.title}" will render as a chart once a data source is connected.`} />;

    default:
      return null;
  }
}

/** Surfaced only if a registry entry's `mockDataKey` doesn't resolve — keeps
 *  a misconfigured widget visible and debuggable instead of silently blank. */
function MissingMockData({ widget }: { widget: DashboardWidgetConfig }) {
  return <EmptyState message={`No mock data is registered for "${widget.title}" yet.`} />;
}
