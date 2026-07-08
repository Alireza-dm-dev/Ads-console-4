"use client";

import { Button } from "@/components/ui/button";
import type { InsightDateRangeFilter, InsightSeverity, InsightStatus, InsightType } from "../types";

const typeOptions: { value: InsightType | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "performance_warning", label: "Performance Warning" },
  { value: "seo_opportunity", label: "SEO Opportunity" },
  { value: "paid_search_waste", label: "Paid Search Waste" },
  { value: "landing_page_issue", label: "Landing Page Issue" },
  { value: "content_opportunity", label: "Content Opportunity" },
  { value: "tracking_issue", label: "Tracking Issue" },
  { value: "budget_suggestion", label: "Budget Suggestion" },
];

const severityOptions: { value: InsightSeverity | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "info", label: "Info" },
  { value: "warning", label: "Warning" },
  { value: "critical", label: "Critical" },
];

const statusOptions: { value: InsightStatus | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "new", label: "New" },
  { value: "acknowledged", label: "Acknowledged" },
  { value: "resolved", label: "Resolved" },
  { value: "dismissed", label: "Dismissed" },
];

const dateRangeOptions: { value: InsightDateRangeFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "last_7_days", label: "Last 7 days" },
  { value: "last_30_days", label: "Last 30 days" },
  { value: "last_90_days", label: "Last 90 days" },
];

interface InsightFiltersProps {
  selectedType: InsightType | "all";
  selectedSeverity: InsightSeverity | "all";
  selectedStatus: InsightStatus | "all";
  selectedDateRange: InsightDateRangeFilter;
  onTypeChange: (value: InsightType | "all") => void;
  onSeverityChange: (value: InsightSeverity | "all") => void;
  onStatusChange: (value: InsightStatus | "all") => void;
  onDateRangeChange: (value: InsightDateRangeFilter) => void;
}

function FilterGroup<T extends string>({
  label,
  options,
  selected,
  onSelect,
}: {
  label: string;
  options: { value: T; label: string }[];
  selected: T;
  onSelect: (value: T) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <Button
            key={option.value}
            type="button"
            size="sm"
            variant={selected === option.value ? "default" : "outline"}
            onClick={() => onSelect(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

/**
 * Presentational filter bar for the insights list — type, severity, status,
 * and date range. Fully controlled: it only reports the user's selections via
 * the `on*Change` callbacks and never filters insight data itself.
 */
export function InsightFilters({
  selectedType,
  selectedSeverity,
  selectedStatus,
  selectedDateRange,
  onTypeChange,
  onSeverityChange,
  onStatusChange,
  onDateRangeChange,
}: InsightFiltersProps) {
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4">
      <FilterGroup label="Type" options={typeOptions} selected={selectedType} onSelect={onTypeChange} />
      <FilterGroup label="Severity" options={severityOptions} selected={selectedSeverity} onSelect={onSeverityChange} />
      <FilterGroup label="Status" options={statusOptions} selected={selectedStatus} onSelect={onStatusChange} />
      <FilterGroup label="Date" options={dateRangeOptions} selected={selectedDateRange} onSelect={onDateRangeChange} />
    </div>
  );
}
