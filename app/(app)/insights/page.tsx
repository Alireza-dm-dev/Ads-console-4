import type { ReactNode } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  Info,
  Layers,
  Lightbulb,
  Sparkles,
  X,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { InsightCard } from "@/modules/insights/components/insight-card";
import type { InsightCardData } from "@/modules/insights/components/insight-card";
import { getGroupedInsightsByBrand, updateInsightStatusBulk } from "@/modules/insights/actions";
import type { GroupedInsightListItem } from "@/modules/insights/actions";
import { revalidatePath } from "next/cache";
import { mockInsights } from "@/modules/insights/mock-data";
import type { InsightSeverity, InsightStatus, InsightType } from "@/modules/insights/types";

// ---------------------------------------------------------------------------
// Filter types
// ---------------------------------------------------------------------------

type DBSeverity = "CRITICAL" | "WARNING" | "INFO";
type DBStatus = "NEW" | "ACKNOWLEDGED" | "RESOLVED" | "DISMISSED";

const VALID_SEVERITIES = new Set<DBSeverity>(["CRITICAL", "WARNING", "INFO"]);
const VALID_STATUSES = new Set<DBStatus>(["NEW", "ACKNOWLEDGED", "RESOLVED", "DISMISSED"]);

function parseSeverity(raw: string | string[] | undefined): DBSeverity | undefined {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val && VALID_SEVERITIES.has(val as DBSeverity)) return val as DBSeverity;
  return undefined;
}

function parseStatus(raw: string | string[] | undefined): DBStatus | undefined {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val && VALID_STATUSES.has(val as DBStatus)) return val as DBStatus;
  return undefined;
}

function insightHref(severity?: DBSeverity, status?: DBStatus): string {
  const params = new URLSearchParams();
  if (severity) params.set("severity", severity);
  if (status) params.set("status", status);
  const qs = params.toString();
  return qs ? `/insights?${qs}` : "/insights";
}

function FilterPill({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition-all duration-150",
        active
          ? "bg-sidebar-primary text-[#0b0b12] border border-transparent"
          : "bg-[var(--glass-surface)] text-sidebar-foreground/62 border border-[var(--glass-border)] hover:bg-[var(--glass-surface-strong)] hover:text-sidebar-foreground",
      )}
    >
      {children}
    </Link>
  );
}

// ---------------------------------------------------------------------------
// DB-to-UI adapter
// ---------------------------------------------------------------------------

function toInsightCardData(group: GroupedInsightListItem): InsightCardData {
  const n = group.entities.length;
  const explanation =
    n > 1
      ? `This rule triggered for ${n} entities — see the details below.`
      : group.description;

  return {
    id: group.groupKey,
    type: group.category.toLowerCase() as InsightType,
    title: group.title,
    explanation,
    severity: group.severity.toLowerCase() as InsightSeverity,
    recommendedAction: group.recommendedAction,
    relatedMetrics: group.relatedMetric ? [group.relatedMetric] : [],
    status: group.status.toLowerCase() as InsightStatus,
    createdAt: group.createdAt,
    entities: group.entities,
  };
}

// ---------------------------------------------------------------------------
// Stat card config
// ---------------------------------------------------------------------------

interface StatConfig {
  label: string;
  icon: typeof Info;
  color: string;
}

const statConfigs: StatConfig[] = [
  { label: "Total insights", icon: Layers, color: "oklch(0.80 0.12 255)" },
  { label: "Critical", icon: AlertOctagon, color: "oklch(0.72 0.19 22)" },
  { label: "Warning", icon: AlertTriangle, color: "oklch(0.82 0.15 70)" },
  { label: "Info", icon: Info, color: "oklch(0.76 0.12 245)" },
];

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default async function InsightsPage(props: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const searchParams = await props.searchParams;

  const activeSeverity = parseSeverity(searchParams.severity);
  const activeStatus = parseStatus(searchParams.status);
  const hasFilters = Boolean(activeSeverity || activeStatus);

  async function handleGroupStatusUpdate(
    status: import("@/lib/generated/prisma/client").InsightStatus,
    ids: string[],
    _formData: FormData,
  ) {
    "use server";
    await updateInsightStatusBulk(ids, status);
    revalidatePath("/insights");
  }

  const groups = await getGroupedInsightsByBrand({ severity: activeSeverity, status: activeStatus });
  const insights: InsightCardData[] = groups.map(toInsightCardData);

  const totalInsights = insights.length;
  const criticalCount = insights.filter((i) => i.severity === "critical").length;
  const warningCount = insights.filter((i) => i.severity === "warning").length;
  const infoCount = insights.filter((i) => i.severity === "info").length;
  const statCounts = [totalInsights, criticalCount, warningCount, infoCount];

  return (
    <div className="dashboard-shell dark relative isolate min-h-full overflow-hidden bg-background text-foreground">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-48 -left-48 size-[34rem] rounded-full bg-[var(--atmosphere-glow-1)] blur-3xl" />
        <div className="absolute -top-40 -right-40 size-[30rem] rounded-full bg-[var(--atmosphere-glow-2)] blur-3xl" />
        <div className="absolute bottom-[-14rem] left-[-10rem] size-[28rem] rounded-full bg-[var(--atmosphere-glow-3)] blur-3xl" />
        <div className="absolute right-[-8rem] bottom-[-16rem] size-[32rem] rounded-full bg-[var(--atmosphere-glow-4)] blur-3xl" />
      </div>
    <div className="relative flex flex-1 flex-col gap-[22px] p-8 pb-12">
      {/* Page header */}
      <div className="flex items-start gap-4">
        <div
          className="flex size-[52px] shrink-0 items-center justify-center rounded-[15px] border"
          style={{
            color: "var(--tint-ai)",
            background: "oklch(0.8 0.15 70 / 14%)",
            borderColor: "oklch(0.8 0.15 70 / 28%)",
          }}
        >
          <Lightbulb className="size-6" />
        </div>
        <div>
          <h1 className="text-[28px] font-[680] tracking-[-0.02em] text-sidebar-foreground">
            Insights
          </h1>
          <p className="mt-[5px] max-w-[680px] text-[14px] leading-[1.5] text-sidebar-foreground/62">
            Plain-language explanations of what your data and rules found &mdash; answering
            &ldquo;what changed&rdquo; and &ldquo;what to test next&rdquo;.
          </p>
        </div>
      </div>

      {/* Banner */}
      <div className="flex items-center gap-[13px] rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)] p-[13px_16px] backdrop-blur-[14px]">
        <span
          className="flex size-8 shrink-0 items-center justify-center rounded-[10px]"
          style={{ color: "var(--tint-ai)", background: "oklch(0.8 0.15 70 / 14%)" }}
        >
          <Sparkles className="size-[17px]" />
        </span>
        <p className="text-[13px] leading-[1.5] text-sidebar-foreground/62">
          Rules detect, AI explains &mdash; rule-based insights are live for Search Console.
          AI-written explanations and more platforms are coming next.
        </p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {statConfigs.map((stat, i) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className="flex flex-col gap-3 rounded-[18px] border border-[var(--glass-border)] bg-[var(--glass-surface)] p-[16px_18px] shadow-[0_16px_40px_-20px_var(--glass-shadow)] backdrop-blur-2xl"
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px]"
                  style={{ color: stat.color, background: stat.color.replace(")", " / 14%)") }}
                >
                  <Icon className="size-4" />
                </span>
                <span className="text-[12.5px] font-medium text-sidebar-foreground/62">
                  {stat.label}
                </span>
              </div>
              <div className="text-[30px] font-[680] leading-none tracking-[-0.02em] text-sidebar-foreground">
                {statCounts[i]}
              </div>
            </div>
          );
        })}
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-[18px] border border-[var(--glass-border)] bg-[var(--glass-surface)] p-[16px_18px] backdrop-blur-[14px]">
        <div className="flex flex-wrap items-center gap-3.5">
          <span className="w-16 shrink-0 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-sidebar-foreground/40">
            Severity
          </span>
          <div className="flex flex-wrap gap-2">
            <FilterPill href={insightHref(undefined, activeStatus)} active={!activeSeverity}>
              All
            </FilterPill>
            <FilterPill href={insightHref("CRITICAL", activeStatus)} active={activeSeverity === "CRITICAL"}>
              Critical
            </FilterPill>
            <FilterPill href={insightHref("WARNING", activeStatus)} active={activeSeverity === "WARNING"}>
              Warning
            </FilterPill>
            <FilterPill href={insightHref("INFO", activeStatus)} active={activeSeverity === "INFO"}>
              Info
            </FilterPill>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3.5">
          <span className="w-16 shrink-0 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-sidebar-foreground/40">
            Status
          </span>
          <div className="flex flex-wrap gap-2">
            <FilterPill href={insightHref(activeSeverity, undefined)} active={!activeStatus}>
              All
            </FilterPill>
            <FilterPill href={insightHref(activeSeverity, "NEW")} active={activeStatus === "NEW"}>
              New
            </FilterPill>
            <FilterPill href={insightHref(activeSeverity, "ACKNOWLEDGED")} active={activeStatus === "ACKNOWLEDGED"}>
              Acknowledged
            </FilterPill>
            <FilterPill href={insightHref(activeSeverity, "RESOLVED")} active={activeStatus === "RESOLVED"}>
              Resolved
            </FilterPill>
            <FilterPill href={insightHref(activeSeverity, "DISMISSED")} active={activeStatus === "DISMISSED"}>
              Dismissed
            </FilterPill>
          </div>
        </div>

        {hasFilters && (
          <div>
            <Link
              href="/insights"
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-sidebar-foreground/62 transition-colors hover:text-sidebar-foreground"
            >
              <X className="size-3" />
              Clear filters
            </Link>
          </div>
        )}
      </div>

      {/* Results */}
      {insights.length > 0 ? (
        <div className="grid grid-cols-1 items-start gap-[18px] lg:grid-cols-2">
          {insights.map((insight, idx) => {
            const ids = groups[idx]?.entities.map((e) => e.id) ?? [];
            if (ids.length === 0) return <InsightCard key={insight.id} insight={insight} />;
            return (
              <InsightCard
                key={insight.id}
                insight={insight}
                onAcknowledge={handleGroupStatusUpdate.bind(null, "ACKNOWLEDGED", ids)}
                onResolve={handleGroupStatusUpdate.bind(null, "RESOLVED", ids)}
                onDismiss={handleGroupStatusUpdate.bind(null, "DISMISSED", ids)}
                onReopen={handleGroupStatusUpdate.bind(null, "NEW", ids)}
              />
            );
          })}
        </div>
      ) : hasFilters ? (
        <div className="flex flex-col items-center gap-2 rounded-[20px] border border-dashed border-[var(--glass-border-strong)] bg-[var(--glass-surface)] px-6 py-12 text-center">
          <Lightbulb className="size-8 text-sidebar-foreground/40" />
          <p className="text-[15px] font-semibold text-sidebar-foreground">
            No insights match these filters
          </p>
          <p className="text-[13px] text-sidebar-foreground/62">
            Try widening the severity or status filter to see more.
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-col items-center gap-2 rounded-[20px] border border-dashed border-[var(--glass-border-strong)] bg-[var(--glass-surface)] px-6 py-12 text-center">
            <Lightbulb className="size-8 text-sidebar-foreground/40" />
            <p className="text-[15px] font-semibold text-sidebar-foreground">
              No real insights yet
            </p>
            <p className="max-w-sm text-[13px] text-sidebar-foreground/62">
              Sync Search Console from{" "}
              <Link href="/connect-google" className="underline underline-offset-2">
                Connect Google
              </Link>
              , open{" "}
              <Link href="/rules/preview" className="underline underline-offset-2">
                Rules Preview
              </Link>
              , then click &ldquo;Create insights from triggered rules&rdquo;.
            </p>
          </div>

          <section>
            <p className="mb-3 font-mono text-[10px] font-semibold uppercase tracking-[0.13em] text-sidebar-foreground/40">
              Demo preview — example insights (not your data)
            </p>
            <div className="grid grid-cols-1 items-start gap-[18px] lg:grid-cols-2">
              {mockInsights.map((insight) => (
                <InsightCard key={insight.id} insight={insight} />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
    </div>
  );
}
