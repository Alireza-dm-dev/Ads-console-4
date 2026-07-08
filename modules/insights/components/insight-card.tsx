"use client";

import { useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle,
  ChevronDown,
  Circle,
  Info,
  X,
} from "lucide-react";

import { cn } from "@/lib/utils";
import type { InsightEntityDetail, InsightSeverity, InsightStatus, InsightSummary, InsightType } from "../types";

const severityConfig: Record<
  InsightSeverity,
  { label: string; icon: typeof Info; colorVar: string; color: string; bg: string; border: string }
> = {
  critical: {
    label: "Critical",
    icon: AlertOctagon,
    colorVar: "--severity-critical",
    color: "oklch(0.72 0.19 22)",
    bg: "oklch(0.72 0.19 22 / 14%)",
    border: "oklch(0.72 0.19 22 / 32%)",
  },
  warning: {
    label: "Warning",
    icon: AlertTriangle,
    colorVar: "--severity-warning",
    color: "oklch(0.82 0.15 70)",
    bg: "oklch(0.82 0.15 70 / 14%)",
    border: "oklch(0.82 0.15 70 / 32%)",
  },
  info: {
    label: "Info",
    icon: Info,
    colorVar: "--severity-info",
    color: "oklch(0.76 0.12 245)",
    bg: "oklch(0.76 0.12 245 / 14%)",
    border: "oklch(0.76 0.12 245 / 32%)",
  },
};

const typeLabels: Record<InsightType, string> = {
  performance_warning: "Performance Warning",
  seo_opportunity: "SEO Opportunity",
  paid_search_waste: "Paid Search Waste",
  landing_page_issue: "Landing Page Issue",
  content_opportunity: "Content Opportunity",
  tracking_issue: "Tracking Issue",
  budget_suggestion: "Budget Risk",
};

const statusConfig: Record<
  InsightStatus,
  { label: string; icon: typeof Info; colorClass: string }
> = {
  new: { label: "New", icon: Circle, colorClass: "text-sidebar-primary" },
  acknowledged: { label: "Acknowledged", icon: Check, colorClass: "text-sidebar-foreground/60" },
  resolved: { label: "Resolved", icon: CheckCircle, colorClass: "text-[oklch(0.74_0.15_158)]" },
  dismissed: { label: "Dismissed", icon: X, colorClass: "text-sidebar-foreground/40" },
};

const sourceTints: Record<string, { label: string; color: string }> = {
  google_ads: { label: "Google Ads", color: "var(--tint-google-ads)" },
  ga4: { label: "GA4", color: "var(--tint-ga4)" },
  search_console: { label: "Search Console", color: "var(--tint-search-console)" },
};

function resolveSource(type: InsightType): { label: string; color: string } {
  if (type === "paid_search_waste" || type === "budget_suggestion") return sourceTints.google_ads;
  if (type === "landing_page_issue" || type === "tracking_issue" || type === "performance_warning") return sourceTints.ga4;
  return sourceTints.search_console;
}

function formatDate(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatActualValue(value: number | null, metric: string | null): string {
  if (value === null) return "—";
  if (metric === "ctr") return `${(value * 100).toFixed(1)}% CTR`;
  if (metric === "averagePosition") return `pos ${value.toFixed(1)}`;
  if (metric === "bounceRate") return `${(value * 100).toFixed(0)}% bounce`;
  if (metric === "conversionRate") return `${(value * 100).toFixed(1)}% CVR`;
  if (Number.isInteger(value)) return value.toLocaleString();
  return value.toFixed(2);
}

export type InsightCardData = InsightSummary & {
  status?: InsightStatus;
  createdAt?: string | Date;
  entities?: InsightEntityDetail[];
};

export interface InsightCardProps {
  insight: InsightCardData;
  onAcknowledge?: (formData: FormData) => Promise<void>;
  onResolve?: (formData: FormData) => Promise<void>;
  onDismiss?: (formData: FormData) => Promise<void>;
  onReopen?: (formData: FormData) => Promise<void>;
}

export function InsightCard({ insight, onAcknowledge, onResolve, onDismiss, onReopen }: InsightCardProps) {
  const entities = insight.entities ?? [];
  const [expanded, setExpanded] = useState(entities.length <= 1);

  const sev = severityConfig[insight.severity];
  const SevIcon = sev.icon;
  const source = resolveSource(insight.type);
  const isDismissed = insight.status === "dismissed";
  const st = insight.status ? statusConfig[insight.status] : null;
  const StIcon = st?.icon;

  return (
    <article
      className={cn(
        "flex flex-col gap-3 rounded-[20px] p-5",
        "bg-[var(--glass-surface)] border border-[var(--glass-border)]",
        "backdrop-blur-[18px] shadow-[0_16px_40px_-20px_var(--glass-shadow)]",
        "transition-opacity duration-200",
        isDismissed && "opacity-[0.58]",
      )}
    >
      {/* Header: category + severity */}
      <div className="flex items-center justify-between gap-2.5">
        <span className="rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface-strong)] px-2.5 py-1 text-[11px] font-semibold tracking-[0.02em] text-sidebar-foreground/62">
          {typeLabels[insight.type]}
        </span>
        <span
          className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold"
          style={{ color: sev.color, background: sev.bg, border: `1px solid ${sev.border}` }}
        >
          <SevIcon className="size-[13px]" />
          {sev.label}
        </span>
      </div>

      {/* Title */}
      <h3 className="text-[18px] font-[650] leading-[1.25] tracking-[-0.01em] text-sidebar-foreground">
        {insight.title}
      </h3>

      {/* Source + date meta */}
      <div className="flex items-center gap-2.5">
        <span className="flex items-center gap-[7px] text-[12px] font-medium text-sidebar-foreground/62">
          <span
            className="size-2 shrink-0 rounded-full"
            style={{ background: source.color, boxShadow: `0 0 8px ${source.color}` }}
          />
          {source.label}
        </span>
        {insight.createdAt && (
          <>
            <span className="size-[3px] rounded-full bg-sidebar-foreground/40" />
            <span className="font-mono text-[12px] text-sidebar-foreground/40">
              {formatDate(insight.createdAt)}
            </span>
          </>
        )}
      </div>

      {/* Description */}
      <p className="text-[13.5px] leading-[1.5] text-sidebar-foreground/62">
        {insight.explanation}
      </p>

      {/* Recommended action */}
      <div
        className="flex gap-2.5 rounded-[13px] border border-[var(--glass-border)] bg-[var(--glass-surface-strong)] p-[13px_15px]"
        style={{ borderLeftWidth: 3, borderLeftColor: sev.color }}
      >
        <ArrowRight className="mt-px size-4 shrink-0" style={{ color: sev.color }} />
        <div className="flex flex-col gap-[3px]">
          <span
            className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em]"
            style={{ color: sev.color }}
          >
            Recommended action
          </span>
          <span className="text-[13px] leading-[1.5] text-sidebar-foreground">
            {insight.recommendedAction}
          </span>
        </div>
      </div>

      {/* Tags */}
      <div className="flex flex-wrap gap-[7px]">
        {insight.relatedMetrics.map((metric) => (
          <span
            key={metric}
            className="rounded-[7px] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-[9px] py-[3px] font-mono text-[11px] text-sidebar-foreground/62"
          >
            {metric}
          </span>
        ))}
      </div>

      {/* Entity expand/collapse */}
      {entities.length > 0 && (
        <>
          {entities.length > 1 ? (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="flex cursor-pointer items-center gap-2 self-start border-none bg-transparent p-[6px_2px] font-sans text-[12.5px] font-semibold text-sidebar-primary transition-colors hover:text-sidebar-foreground"
            >
              <ChevronDown
                className={cn("size-4 transition-transform duration-200", expanded && "rotate-180")}
              />
              {entities.length} triggered entities
            </button>
          ) : (
            <span className="px-[2px] text-[12.5px] font-semibold text-sidebar-primary">
              1 triggered entity
            </span>
          )}
          {expanded && (
            <div className="flex flex-col gap-0.5 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-surface-strong)] p-1.5">
              {entities.map((entity) => (
                <div key={entity.id} className="flex items-center gap-2.5 rounded-lg px-[9px] py-[7px]">
                  <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-sidebar-foreground">
                    {entity.entityName ?? "(unnamed)"}
                  </span>
                  {entity.metric !== null && entity.actualValue !== null && (
                    <span className="shrink-0 text-[12px] text-sidebar-foreground/62">
                      {formatActualValue(entity.actualValue, entity.metric)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Divider + footer */}
      {(st || onAcknowledge || onResolve || onDismiss || onReopen) && (
        <>
          <div className="my-0.5 h-px bg-[var(--glass-border)]" />
          <div className="flex items-center justify-between gap-2.5">
            {st && StIcon && (
              <span className={cn("flex items-center gap-[7px] text-[12px] font-semibold", st.colorClass)}>
                <StIcon className="size-[13px]" />
                {st.label}
              </span>
            )}
            <span className="flex gap-2">
              {insight.status === "new" && onAcknowledge && (
                <form action={onAcknowledge}>
                  <button
                    type="submit"
                    className={cn(
                      "cursor-pointer rounded-[9px] border border-[var(--glass-border-strong)] bg-[var(--glass-surface-strong)] px-[13px] py-[7px]",
                      "font-sans text-[12.5px] font-semibold text-sidebar-foreground",
                      "transition-colors hover:bg-[var(--glass-surface)]",
                    )}
                  >
                    Acknowledge
                  </button>
                </form>
              )}
              {insight.status === "acknowledged" && onResolve && (
                <form action={onResolve}>
                  <button
                    type="submit"
                    className={cn(
                      "cursor-pointer rounded-[9px] border border-[var(--glass-border-strong)] bg-[var(--glass-surface-strong)] px-[13px] py-[7px]",
                      "font-sans text-[12.5px] font-semibold text-sidebar-foreground",
                      "transition-colors hover:bg-[var(--glass-surface)]",
                    )}
                  >
                    Resolve
                  </button>
                </form>
              )}
              {(insight.status === "new" || insight.status === "acknowledged") && onDismiss && (
                <form action={onDismiss}>
                  <button
                    type="submit"
                    className={cn(
                      "cursor-pointer rounded-[9px] border border-[var(--glass-border)] bg-transparent px-[13px] py-[7px]",
                      "font-sans text-[12.5px] font-semibold text-sidebar-foreground/62",
                      "transition-colors hover:bg-[var(--glass-surface)] hover:text-sidebar-foreground",
                    )}
                  >
                    Dismiss
                  </button>
                </form>
              )}
              {(insight.status === "resolved" || insight.status === "dismissed") && onReopen && (
                <form action={onReopen}>
                  <button
                    type="submit"
                    className={cn(
                      "cursor-pointer rounded-[9px] border border-[var(--glass-border)] bg-transparent px-[13px] py-[7px]",
                      "font-sans text-[12.5px] font-semibold text-sidebar-foreground/62",
                      "transition-colors hover:bg-[var(--glass-surface)] hover:text-sidebar-foreground",
                    )}
                  >
                    Reopen
                  </button>
                </form>
              )}
            </span>
          </div>
        </>
      )}
    </article>
  );
}
