import { BarChart3, Calendar, FileText, FlaskConical, Megaphone, Plus, Search, Tag, Wrench } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ActivityType, ManualActivity } from "../types";

export const activityTypeMeta: Record<ActivityType, { label: string; icon: typeof Search }> = {
  seo: { label: "SEO", icon: Search },
  google_ads: { label: "Google Ads", icon: Megaphone },
  content: { label: "Content", icon: FileText },
  technical: { label: "Technical", icon: Wrench },
  cro: { label: "CRO", icon: FlaskConical },
  analytics: { label: "Analytics", icon: BarChart3 },
  other: { label: "Other", icon: Tag },
};

export function formatActivityDate(value: string): string {
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/**
 * List of manually logged project activities — SEO, ads, content, technical,
 * CRO, etc. The "Add activity" button opens a sheet (rendered by the parent)
 * to add new entries to local state; editing existing entries isn't wired up yet.
 */
export function ManualActivityList({
  activities,
  onAddActivity,
}: {
  activities: ManualActivity[];
  onAddActivity: () => void;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <CardTitle>Manual Project Activities</CardTitle>
          <CardDescription className="max-w-xl">
            SEO, ads, content, and other marketing work logged for a period. These activities will
            be included alongside metrics and insights once report generation is connected.
          </CardDescription>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={onAddActivity}>
          <Plus aria-hidden className="size-3.5" />
          Add activity
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col">
        {activities.map((activity) => {
          const meta = activityTypeMeta[activity.type];
          const TypeIcon = meta.icon;
          return (
            <div
              key={activity.id}
              className="flex flex-col gap-2 border-b border-border py-4 first:pt-0 last:border-b-0 last:pb-0"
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
              <h4 className="text-sm font-semibold text-foreground">{activity.title}</h4>
              <p className="text-sm text-muted-foreground">{activity.description}</p>
              {activity.owner && <span className="text-xs text-muted-foreground">Owner: {activity.owner}</span>}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
