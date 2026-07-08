"use client";

import { useEffect, useRef, useState } from "react";

import { AlertTriangle, Calendar, CheckCircle2, FileText, FilterX, Pencil, Plus, RotateCcw, Search, Sparkles, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { AddActivitySheet } from "@/modules/reports/components/add-activity-sheet";
import { AddReportSheet } from "@/modules/reports/components/add-report-sheet";
import { ManualActivityList } from "@/modules/reports/components/manual-activity-list";
import { ReportCard } from "@/modules/reports/components/report-card";
import { ReportDetailSheet } from "@/modules/reports/components/report-detail-sheet";
import { mockManualActivities, mockReports } from "@/modules/reports/mock-data";
import type {
  ManualActivity,
  ManualActivityFormInput,
  ReportCadence,
  ReportFormInput,
  ReportListItem,
  ReportStatusUi,
} from "@/modules/reports/types";

const cadenceQuickFilters: { value: ReportCadence | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "client", label: "Client" },
];

const statusQuickFilters: { value: ReportStatusUi | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "ready", label: "Ready" },
  { value: "draft", label: "Draft" },
  { value: "failed", label: "Needs attention" },
];

const REPORTS_STORAGE_KEY = "reports-state";
const MANUAL_ACTIVITIES_STORAGE_KEY = "reports-manual-activities-state";
const CADENCE_FILTER_STORAGE_KEY = "reports-cadence-filter";
const STATUS_FILTER_STORAGE_KEY = "reports-status-filter";
const SEARCH_QUERY_STORAGE_KEY = "reports-search-query";

function readSessionStorageJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;

  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function readCadenceFilter(): ReportCadence | "all" {
  const value = readSessionStorageJson<unknown>(CADENCE_FILTER_STORAGE_KEY, "all");
  return value === "all" || value === "monthly" || value === "weekly" || value === "client" ? value : "all";
}

function readStatusFilter(): ReportStatusUi | "all" {
  const value = readSessionStorageJson<unknown>(STATUS_FILTER_STORAGE_KEY, "all");
  return value === "all" || value === "ready" || value === "draft" || value === "failed" ? value : "all";
}

function readSearchQuery(): string {
  const value = readSessionStorageJson<unknown>(SEARCH_QUERY_STORAGE_KEY, "");
  return typeof value === "string" ? value : "";
}

function normalizeStoredReports(value: unknown[]): ReportListItem[] {
  return value.map((item) => {
    if (item && typeof item === "object" && (item as { cadence?: unknown }).cadence === "daily") {
      return { ...item, cadence: "monthly" } as ReportListItem;
    }
    return item as ReportListItem;
  });
}

function writeSessionStorageJson(key: string, value: unknown) {
  if (typeof window === "undefined") return;

  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore write failures, e.g. storage disabled or full.
  }
}

function clearSessionStorageItem(key: string) {
  if (typeof window === "undefined") return;

  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore removal failures, e.g. storage disabled.
  }
}

export default function ReportsPage() {
  const [reports, setReports] = useState<ReportListItem[]>(mockReports);
  const [manualActivities, setManualActivities] = useState<ManualActivity[]>(mockManualActivities);
  const [isAddActivityOpen, setIsAddActivityOpen] = useState(false);
  const [isAddReportOpen, setIsAddReportOpen] = useState(false);
  const [selectedReport, setSelectedReport] = useState<ReportListItem | null>(null);
  const [isReportDetailOpen, setIsReportDetailOpen] = useState(false);
  const [cadenceFilter, setCadenceFilter] = useState<ReportCadence | "all">("all");
  const [statusFilter, setStatusFilter] = useState<ReportStatusUi | "all">("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isConfirmingReset, setIsConfirmingReset] = useState(false);
  const [hasLoadedSessionState, setHasLoadedSessionState] = useState(false);
  const hasLoadedSessionRef = useRef(false);

  useEffect(() => {
    if (!hasLoadedSessionRef.current) {
      hasLoadedSessionRef.current = true;

      const storedReports = readSessionStorageJson<unknown>(REPORTS_STORAGE_KEY, null);
      const nextReports = Array.isArray(storedReports) ? normalizeStoredReports(storedReports) : mockReports;
      setReports(nextReports);

      const storedActivities = readSessionStorageJson<unknown>(MANUAL_ACTIVITIES_STORAGE_KEY, null);
      const nextActivities = Array.isArray(storedActivities) ? (storedActivities as ManualActivity[]) : mockManualActivities;
      setManualActivities(nextActivities);

      setCadenceFilter(readCadenceFilter());
      setStatusFilter(readStatusFilter());
      setSearchQuery(readSearchQuery());

      setHasLoadedSessionState(true);
    }
  }, []);

  useEffect(() => {
    if (!hasLoadedSessionState) return;
    writeSessionStorageJson(REPORTS_STORAGE_KEY, reports);
  }, [reports, hasLoadedSessionState]);

  useEffect(() => {
    if (!hasLoadedSessionState) return;
    writeSessionStorageJson(MANUAL_ACTIVITIES_STORAGE_KEY, manualActivities);
  }, [manualActivities, hasLoadedSessionState]);

  useEffect(() => {
    if (!hasLoadedSessionState) return;
    writeSessionStorageJson(CADENCE_FILTER_STORAGE_KEY, cadenceFilter);
  }, [cadenceFilter, hasLoadedSessionState]);

  useEffect(() => {
    if (!hasLoadedSessionState) return;
    writeSessionStorageJson(STATUS_FILTER_STORAGE_KEY, statusFilter);
  }, [statusFilter, hasLoadedSessionState]);

  useEffect(() => {
    if (!hasLoadedSessionState) return;
    writeSessionStorageJson(SEARCH_QUERY_STORAGE_KEY, searchQuery);
  }, [searchQuery, hasLoadedSessionState]);

  const totalReports = reports.length;
  const readyCount = reports.filter((report) => report.status === "ready").length;
  const draftCount = reports.filter((report) => report.status === "draft").length;
  const failedCount = reports.filter((report) => report.status === "failed").length;

  const hasActiveFilters = cadenceFilter !== "all" || statusFilter !== "all" || searchQuery.trim() !== "";

  const filterSummaryParts: string[] = [];
  if (cadenceFilter !== "all") {
    const cadenceLabel = cadenceQuickFilters.find((filter) => filter.value === cadenceFilter)?.label;
    if (cadenceLabel) filterSummaryParts.push(cadenceLabel);
  }
  if (statusFilter !== "all") {
    const statusLabel = statusQuickFilters.find((filter) => filter.value === statusFilter)?.label;
    if (statusLabel) filterSummaryParts.push(statusLabel);
  }
  if (searchQuery.trim() !== "") {
    filterSummaryParts.push(`"${searchQuery.trim()}"`);
  }

  const normalizedSearchQuery = searchQuery.trim().toLowerCase();

  const filteredReports = reports.filter((report) => {
    const matchesCadence = cadenceFilter === "all" || report.cadence === cadenceFilter;
    const matchesStatus = statusFilter === "all" || report.status === statusFilter;
    const matchesSearch =
      normalizedSearchQuery === "" ||
      report.headline.toLowerCase().includes(normalizedSearchQuery) ||
      report.summary.toLowerCase().includes(normalizedSearchQuery) ||
      report.keyMetrics.some(
        (metric) =>
          metric.label.toLowerCase().includes(normalizedSearchQuery) ||
          metric.value.toLowerCase().includes(normalizedSearchQuery)
      );

    return matchesCadence && matchesStatus && matchesSearch;
  });

  const relatedActivities = selectedReport
    ? manualActivities.filter(
        (activity) =>
          activity.relatedReportId === selectedReport.id ||
          (activity.date >= selectedReport.periodStart && activity.date <= selectedReport.periodEnd)
      )
    : [];

  function handleAddManualActivity(input: ManualActivityFormInput) {
    const newActivity: ManualActivity = {
      id: `activity-${Date.now()}`,
      ...input,
    };
    setManualActivities((prev) => [newActivity, ...prev]);
  }

  function handleAddReport(input: ReportFormInput) {
    const newReport: ReportListItem = {
      id: `report-${Date.now()}`,
      ...input,
    };
    setReports((prev) => [newReport, ...prev]);
  }

  function handleViewReport(report: ReportListItem) {
    setSelectedReport(report);
    setIsReportDetailOpen(true);
  }

  function handleClearFilters() {
    setCadenceFilter("all");
    setStatusFilter("all");
    setSearchQuery("");
  }

  function handleResetSessionData() {
    clearSessionStorageItem(REPORTS_STORAGE_KEY);
    clearSessionStorageItem(MANUAL_ACTIVITIES_STORAGE_KEY);
    clearSessionStorageItem(CADENCE_FILTER_STORAGE_KEY);
    clearSessionStorageItem(STATUS_FILTER_STORAGE_KEY);
    clearSessionStorageItem(SEARCH_QUERY_STORAGE_KEY);

    setReports(mockReports);
    setManualActivities(mockManualActivities);
    setCadenceFilter("all");
    setStatusFilter("all");
    setSearchQuery("");

    setIsAddActivityOpen(false);
    setIsAddReportOpen(false);
    setIsReportDetailOpen(false);
    setSelectedReport(null);
    setIsConfirmingReset(false);
  }

  function handleResetButtonClick() {
    if (isConfirmingReset) {
      handleResetSessionData();
    } else {
      setIsConfirmingReset(true);
    }
  }

  function handleCancelReset() {
    setIsConfirmingReset(false);
  }

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <FileText className="size-6" />
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
            <p className="max-w-2xl text-muted-foreground">
              Weekly and monthly summaries of performance and insights — a record you can look back on
              without re-checking every platform.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isConfirmingReset && (
            <Button type="button" variant="ghost" size="sm" onClick={handleCancelReset}>
              Cancel
            </Button>
          )}
          <Button
            type="button"
            variant={isConfirmingReset ? "destructive" : "secondary"}
            size="sm"
            onClick={handleResetButtonClick}
          >
            <RotateCcw aria-hidden className="size-3.5" />
            {isConfirmingReset ? "Confirm reset" : "Reset session data"}
          </Button>
          <Button type="button" size="sm" onClick={() => setIsAddReportOpen(true)}>
            <Plus aria-hidden className="size-3.5" />
            Add report
          </Button>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
        <Sparkles aria-hidden className="mt-0.5 size-4 shrink-0" />
        <p>Mock reports shown until the metric, insight, and manual activity pipelines are connected.</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-1.5">
              <FileText aria-hidden className="size-3.5" />
              Total reports
            </CardDescription>
            <CardTitle className="text-2xl">{totalReports}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-1.5">
              <CheckCircle2 aria-hidden className="size-3.5" />
              Ready
            </CardDescription>
            <CardTitle className="text-2xl">{readyCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-1.5">
              <Pencil aria-hidden className="size-3.5" />
              Drafts
            </CardDescription>
            <CardTitle className="text-2xl">{draftCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-1.5">
              <AlertTriangle aria-hidden className="size-3.5" />
              Needs attention
            </CardDescription>
            <CardTitle className="text-2xl">{failedCount}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          <Calendar aria-hidden className="size-3.5" />
          Cadence
        </span>
        <div className="flex flex-wrap gap-1.5">
          {cadenceQuickFilters.map((filter) => (
            <Button
              key={filter.value}
              type="button"
              size="sm"
              variant={filter.value === cadenceFilter ? "default" : "secondary"}
              onClick={() => setCadenceFilter(filter.value)}
            >
              {filter.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          <CheckCircle2 aria-hidden className="size-3.5" />
          Status
        </span>
        <div className="flex flex-wrap gap-1.5">
          {statusQuickFilters.map((filter) => (
            <Button
              key={filter.value}
              type="button"
              size="sm"
              variant={filter.value === statusFilter ? "default" : "secondary"}
              onClick={() => setStatusFilter(filter.value)}
            >
              {filter.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          <Search aria-hidden className="size-3.5" />
          Search
        </span>
        <div className="relative max-w-sm">
          <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search reports by headline or summary..."
            className="pl-8 pr-8"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X aria-hidden className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {hasActiveFilters && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="outline" className="text-muted-foreground">
            Filtered: {filterSummaryParts.join(", ")}
          </Badge>
          <Button type="button" variant="ghost" size="sm" onClick={handleClearFilters}>
            <FilterX aria-hidden className="size-3.5" />
            Clear filters
          </Button>
        </div>
      )}

      {filteredReports.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {filteredReports.map((report) => (
            <ReportCard key={report.id} report={report} onView={handleViewReport} />
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          No reports match these filters.
        </p>
      )}

      <ManualActivityList activities={manualActivities} onAddActivity={() => setIsAddActivityOpen(true)} />

      <AddActivitySheet
        open={isAddActivityOpen}
        onOpenChange={setIsAddActivityOpen}
        reports={reports}
        onAdd={handleAddManualActivity}
      />

      <AddReportSheet open={isAddReportOpen} onOpenChange={setIsAddReportOpen} onAdd={handleAddReport} />

      <ReportDetailSheet
        open={isReportDetailOpen}
        onOpenChange={setIsReportDetailOpen}
        report={selectedReport}
        relatedActivities={relatedActivities}
      />
    </div>
  );
}
