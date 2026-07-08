import { AlertOctagon, AlertTriangle, ArrowRight, Clock, Info, MessageSquare } from "lucide-react";

import { cn } from "@/lib/utils";
import type { InsightPrioritySeverity, InsightPromptCardData } from "../mock-data";

const severityMeta: Record<
  InsightPrioritySeverity,
  { label: string; icon: typeof Info; textClassName: string; badgeClassName: string }
> = {
  info: {
    label: "Info",
    icon: Info,
    textClassName: "text-[var(--severity-info)]",
    badgeClassName: "border-[var(--severity-info)]/30 bg-[var(--severity-info)]/10",
  },
  warning: {
    label: "Warning",
    icon: AlertTriangle,
    textClassName: "text-[var(--severity-warning)]",
    badgeClassName: "border-[var(--severity-warning)]/30 bg-[var(--severity-warning)]/10",
  },
  critical: {
    label: "Critical",
    icon: AlertOctagon,
    textClassName: "text-[var(--severity-critical)]",
    badgeClassName: "border-[var(--severity-critical)]/30 bg-[var(--severity-critical)]/10",
  },
};

function buildInvestigateUrl(data: InsightPromptCardData): string {
  const payload = {
    title: data.title,
    platform: data.relatedPlatform,
    metric: data.relatedMetric,
    period: data.period ?? "Last 7 days",
    periodDays: data.periodDays ?? 7,
    severity: data.severity,
    explanation: data.explanation,
    recommendedAction: data.recommendedAction,
  };
  return `/chatbot?insight=${encodeURIComponent(JSON.stringify(payload))}`;
}

export function InsightCard({ data }: { data: InsightPromptCardData }) {
  const severity = severityMeta[data.severity];
  const SeverityIcon = severity.icon;

  return (
    <article className="flex h-full flex-col gap-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface-strong)] p-4 shadow-[0_16px_40px_-20px_var(--glass-shadow)] backdrop-blur-xl ring-1 ring-inset ring-[var(--glass-highlight)]/40 sm:p-5">
      {/* Period + severity row */}
      <div className="flex items-center justify-between gap-2">
        {data.period && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface)] px-2.5 py-1 text-xs font-medium text-foreground/80">
            <Clock aria-hidden className="size-3" />
            {data.period}
          </span>
        )}
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
            severity.textClassName,
            severity.badgeClassName,
          )}
        >
          <SeverityIcon aria-hidden className="size-3.5" />
          {severity.label}
        </span>
      </div>

      <h3 className="text-base font-semibold text-foreground">{data.title}</h3>

      <p className="text-sm text-muted-foreground">{data.explanation}</p>

      <div className="mt-auto flex flex-col gap-3 border-t border-[var(--glass-border)] pt-3 text-sm">
        <p className="flex items-start gap-2 text-foreground/90">
          <ArrowRight aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>{data.recommendedAction}</span>
        </p>
        <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <dt className="font-medium text-foreground/70">Platform</dt>
            <dd>{data.relatedPlatform}</dd>
          </div>
          <div className="flex items-center gap-1.5">
            <dt className="font-medium text-foreground/70">Metric</dt>
            <dd>{data.relatedMetric}</dd>
          </div>
        </dl>
        <a
          href={buildInvestigateUrl(data)}
          className={cn(
            "inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--glass-border)]",
            "bg-[var(--glass-surface)] px-3.5 py-2 text-xs font-medium text-foreground/90",
            "transition-colors hover:bg-[var(--glass-surface-strong)] hover:border-[var(--glass-highlight)]",
          )}
        >
          <MessageSquare aria-hidden className="size-3.5" />
          Investigate with chatbot
        </a>
      </div>
    </article>
  );
}
