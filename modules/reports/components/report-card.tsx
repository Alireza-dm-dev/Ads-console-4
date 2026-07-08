import { AlertTriangle, ArrowRight, Calendar, CheckCircle2, Minus, Pencil, TrendingDown, TrendingUp } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { ReportCadence, ReportListItem, ReportMetricSummary, ReportStatusUi } from "../types";

export const cadenceLabels: Record<ReportCadence, string> = {
  weekly: "Weekly Report",
  monthly: "Monthly Report",
  client: "Client Report",
};

export const statusMeta: Record<
  ReportStatusUi,
  { label: string; icon: typeof CheckCircle2; badgeVariant: "default" | "secondary" | "destructive" }
> = {
  ready: { label: "Ready", icon: CheckCircle2, badgeVariant: "default" },
  draft: { label: "Draft", icon: Pencil, badgeVariant: "secondary" },
  failed: { label: "Needs attention", icon: AlertTriangle, badgeVariant: "destructive" },
};

export const trendIcons: Record<NonNullable<ReportMetricSummary["trend"]>, typeof TrendingUp> = {
  up: TrendingUp,
  down: TrendingDown,
  flat: Minus,
};

export function formatPeriodLabel(periodStart: string, periodEnd: string): string {
  const start = new Date(periodStart);
  const end = new Date(periodEnd);

  if (periodStart === periodEnd) {
    return start.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  const endLabel = end.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  if (start.getFullYear() === end.getFullYear()) {
    const startLabel = start.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return `${startLabel} – ${endLabel}`;
  }

  const startLabel = start.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return `${startLabel} – ${endLabel}`;
}

/**
 * Renders one report — cadence + status, period, headline, narrative
 * summary, and (if present) key metric chips. "View report" opens a
 * read-only detail Sheet via `onView`, if provided.
 */
export function ReportCard({ report, onView }: { report: ReportListItem; onView?: (report: ReportListItem) => void }) {
  const status = statusMeta[report.status];
  const StatusIcon = status.icon;

  return (
    <Card className="h-full">
      <CardHeader className="gap-3">
        <div className="flex items-start justify-between gap-3">
          <Badge variant="outline" className="text-muted-foreground">
            {cadenceLabels[report.cadence]}
          </Badge>
          <Badge variant={status.badgeVariant}>
            <StatusIcon aria-hidden className="size-3" />
            {status.label}
          </Badge>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Calendar aria-hidden className="size-3.5" />
          <span>{formatPeriodLabel(report.periodStart, report.periodEnd)}</span>
        </div>
        <h3 className="text-base font-semibold text-foreground">{report.headline}</h3>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">{report.summary}</p>

        {report.keyMetrics.length > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {report.keyMetrics.map((metric) => {
              const TrendIcon = metric.trend ? trendIcons[metric.trend] : null;
              return (
                <div
                  key={metric.label}
                  className="flex flex-col gap-0.5 rounded-lg border border-border bg-muted/40 p-2.5"
                >
                  <span className="text-xs text-muted-foreground">{metric.label}</span>
                  <span className="text-sm font-semibold text-foreground">{metric.value}</span>
                  {metric.delta && (
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      {TrendIcon && <TrendIcon aria-hidden className="size-3" />}
                      {metric.delta}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex justify-end border-t border-border pt-3">
          <Button type="button" variant="outline" size="sm" onClick={() => onView?.(report)}>
            View report
            <ArrowRight aria-hidden className="size-3.5" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
