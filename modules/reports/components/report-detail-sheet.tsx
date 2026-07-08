import { Calendar } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { activityTypeMeta, formatActivityDate } from "@/modules/reports/components/manual-activity-list";
import { cadenceLabels, formatPeriodLabel, statusMeta, trendIcons } from "@/modules/reports/components/report-card";
import type { ManualActivity, ReportListItem } from "@/modules/reports/types";

interface ReportDetailSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  report: ReportListItem | null;
  relatedActivities: ManualActivity[];
}

/**
 * Read-only detail Sheet for a single report — cadence/status, period,
 * headline, summary, key metrics, and any manual activities logged for the
 * same period. No editing, exporting, or generation actions.
 */
export function ReportDetailSheet({ open, onOpenChange, report, relatedActivities }: ReportDetailSheetProps) {
  const status = report ? statusMeta[report.status] : null;
  const StatusIcon = status?.icon;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex flex-col">
        {report && status && (
          <>
            <SheetHeader>
              <div className="flex items-center justify-between gap-3 pr-8">
                <Badge variant="outline" className="text-muted-foreground">
                  {cadenceLabels[report.cadence]}
                </Badge>
                <Badge variant={status.badgeVariant}>
                  {StatusIcon && <StatusIcon aria-hidden className="size-3" />}
                  {status.label}
                </Badge>
              </div>
              <SheetTitle>{report.headline}</SheetTitle>
              <SheetDescription className="flex items-center gap-1.5">
                <Calendar aria-hidden className="size-3.5" />
                {formatPeriodLabel(report.periodStart, report.periodEnd)}
              </SheetDescription>
            </SheetHeader>

            <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
              <p className="text-sm text-muted-foreground">{report.summary}</p>

              {report.keyMetrics.length > 0 && (
                <div className="flex flex-col gap-2">
                  <h4 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Key metrics</h4>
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
                </div>
              )}

              {relatedActivities.length > 0 && (
                <div className="flex flex-col gap-2">
                  <h4 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Related manual activities
                  </h4>
                  <div className="flex flex-col">
                    {relatedActivities.map((activity) => {
                      const meta = activityTypeMeta[activity.type];
                      const TypeIcon = meta.icon;
                      return (
                        <div
                          key={activity.id}
                          className="flex flex-col gap-1.5 border-b border-border py-3 first:pt-0 last:border-b-0 last:pb-0"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <Badge variant="outline" className="text-muted-foreground">
                              <TypeIcon aria-hidden className="size-3" />
                              {meta.label}
                            </Badge>
                            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <Calendar aria-hidden className="size-3.5" />
                              {formatActivityDate(activity.date)}
                            </span>
                          </div>
                          <h5 className="text-sm font-semibold text-foreground">{activity.title}</h5>
                          <p className="text-sm text-muted-foreground">{activity.description}</p>
                          {activity.owner && (
                            <span className="text-xs text-muted-foreground">Owner: {activity.owner}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
