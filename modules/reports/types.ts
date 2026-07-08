/**
 * Shared types for the reports module.
 *
 * Mirrors the eventual `Report` database table shape — a stored snapshot of
 * key metrics and insights for a given date range and cadence.
 */

export type ReportCadence = "monthly" | "weekly" | "client";

export interface ReportSummary {
  id: string;
  cadence: ReportCadence;
  periodStart: string;
  periodEnd: string;
  headline: string;
}

/** Mirrors the Prisma `ReportStatus` enum (lowercase, like `ReportCadence`). */
export type ReportStatusUi = "draft" | "ready" | "failed";

/** One metric or highlight surfaced on a report card. */
export interface ReportMetricSummary {
  label: string;
  value: string;
  /** Pre-formatted change vs. the previous period, e.g. "+4.2%". */
  delta?: string;
  trend?: "up" | "down" | "flat";
}

/** UI-facing report shape — `ReportSummary` plus status, narrative summary, and key metrics. */
export interface ReportListItem extends ReportSummary {
  summary: string;
  status: ReportStatusUi;
  keyMetrics: ReportMetricSummary[];
}

/** Categories of manual marketing/project work that can be logged for a period. */
export type ActivityType = "seo" | "google_ads" | "content" | "technical" | "cro" | "analytics" | "other";

/**
 * A manually logged piece of work — SEO, ads, content, technical, CRO, etc. —
 * surfaced alongside a report's metrics and insights for the same period.
 */
export interface ManualActivity {
  id: string;
  type: ActivityType;
  title: string;
  description: string;
  date: string;
  owner?: string;
  relatedReportId?: string;
}

/** Input shape for the "Add activity" form — `ManualActivity` minus the generated `id`. */
export type ManualActivityFormInput = Omit<ManualActivity, "id">;

/** Input shape for the "Add report" form — `ReportListItem` minus the generated `id`. */
export type ReportFormInput = Omit<ReportListItem, "id">;
