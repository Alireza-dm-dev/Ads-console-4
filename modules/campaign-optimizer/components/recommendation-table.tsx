"use client";

import { useMemo, useState, useCallback } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  exportTableToCsv,
  exportTableToExcel,
  exportTableToPdf,
  type ExportColumn,
  type ExportRow,
} from "@/modules/dashboard/utils/export-table";
import type { Recommendation, RecommendationPriority, RecommendationType } from "../types";

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

function fmt(n: number): string {
  return n.toLocaleString("en-US");
}

function fmtCurrency(n: number): string {
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtPct(n: number): string {
  return `${(n * 100).toFixed(2)}%`;
}

// ---------------------------------------------------------------------------
// Badges
// ---------------------------------------------------------------------------

const PRIORITY_STYLES: Record<RecommendationPriority, string> = {
  high: "border-destructive/30 bg-destructive/15 text-destructive",
  medium: "border-amber-400/30 bg-amber-400/15 text-amber-400",
  low: "border-muted-foreground/20 bg-muted-foreground/10 text-muted-foreground",
};

function PriorityBadge({ priority }: { priority: RecommendationPriority }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", PRIORITY_STYLES[priority])}>
      {priority}
    </span>
  );
}

const ACTION_LABELS: Record<RecommendationType, string> = {
  add_negative: "Add negative",
  review_search_term: "Review term",
  add_as_keyword: "Add as keyword",
  pause_keyword: "Pause",
  remove_keyword: "Remove",
  change_match_type: "Change match",
};

const ACTION_STYLES: Record<RecommendationType, string> = {
  add_negative: "border-destructive/25 bg-destructive/10 text-destructive",
  review_search_term: "border-orange-400/25 bg-orange-400/10 text-orange-400",
  add_as_keyword: "border-emerald-500/25 bg-emerald-500/10 text-emerald-400",
  pause_keyword: "border-amber-400/25 bg-amber-400/10 text-amber-400",
  remove_keyword: "border-red-400/25 bg-red-400/10 text-red-400",
  change_match_type: "border-blue-400/25 bg-blue-400/10 text-blue-400",
};

function ActionBadge({ type }: { type: RecommendationType }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide whitespace-nowrap", ACTION_STYLES[type])}>
      {ACTION_LABELS[type]}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Sort/filter types
// ---------------------------------------------------------------------------

type SortDirection = "asc" | "desc";

interface SortState {
  key: string;
  dir: SortDirection;
}

interface FilterValues {
  text: string;
  priority: RecommendationPriority | "all";
  actionType: RecommendationType | "all";
  minCost: string;
  minClicks: string;
  minImpressions: string;
  minConversions: string;
}

const EMPTY_FILTERS: FilterValues = {
  text: "",
  priority: "all",
  actionType: "all",
  minCost: "",
  minClicks: "",
  minImpressions: "",
  minConversions: "",
};

const PRIORITY_ORDER: Record<RecommendationPriority, number> = { high: 0, medium: 1, low: 2 };

function filtersAreEmpty(f: FilterValues): boolean {
  return f.text === "" && f.priority === "all" && f.actionType === "all"
    && f.minCost === "" && f.minClicks === "" && f.minImpressions === "" && f.minConversions === "";
}

// ---------------------------------------------------------------------------
// Column definition
// ---------------------------------------------------------------------------

interface ColDef {
  key: string;
  label: string;
  align?: "left" | "right";
  sortable?: boolean;
  minWidth?: string;
  render: (r: Recommendation) => React.ReactNode;
  exportValue: (r: Recommendation) => string | number;
}

// ---------------------------------------------------------------------------
// Sorting
// ---------------------------------------------------------------------------

function compareRows(a: Recommendation, b: Recommendation, key: string, dir: SortDirection): number {
  let cmp = 0;

  switch (key) {
    case "priority":
      cmp = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
      break;
    case "type":
      cmp = a.type.localeCompare(b.type);
      break;
    case "term":
      cmp = a.term.localeCompare(b.term);
      break;
    case "campaignName":
      cmp = a.campaignName.localeCompare(b.campaignName);
      break;
    case "adGroupName":
      cmp = a.adGroupName.localeCompare(b.adGroupName);
      break;
    case "cost":
      cmp = a.cost - b.cost;
      break;
    case "clicks":
      cmp = a.clicks - b.clicks;
      break;
    case "impressions":
      cmp = a.impressions - b.impressions;
      break;
    case "conversions":
      cmp = a.conversions - b.conversions;
      break;
    case "ctr":
      cmp = a.ctr - b.ctr;
      break;
    case "cpa":
      cmp = (a.cpa ?? Infinity) - (b.cpa ?? Infinity);
      break;
    case "score":
      cmp = a.score - b.score;
      break;
    default:
      cmp = 0;
  }

  return dir === "desc" ? -cmp : cmp;
}

// ---------------------------------------------------------------------------
// Filtering
// ---------------------------------------------------------------------------

function applyFilters(rows: Recommendation[], f: FilterValues): Recommendation[] {
  let result = rows;

  if (f.text) {
    const q = f.text.toLowerCase();
    result = result.filter((r) =>
      r.term.toLowerCase().includes(q)
      || r.campaignName.toLowerCase().includes(q)
      || r.adGroupName.toLowerCase().includes(q)
      || r.reason.toLowerCase().includes(q),
    );
  }

  if (f.priority !== "all") {
    result = result.filter((r) => r.priority === f.priority);
  }

  if (f.actionType !== "all") {
    result = result.filter((r) => r.type === f.actionType);
  }

  const minCost = f.minCost !== "" ? parseFloat(f.minCost) : NaN;
  if (!isNaN(minCost)) result = result.filter((r) => r.cost >= minCost);

  const minClicks = f.minClicks !== "" ? parseFloat(f.minClicks) : NaN;
  if (!isNaN(minClicks)) result = result.filter((r) => r.clicks >= minClicks);

  const minImpr = f.minImpressions !== "" ? parseFloat(f.minImpressions) : NaN;
  if (!isNaN(minImpr)) result = result.filter((r) => r.impressions >= minImpr);

  const minConv = f.minConversions !== "" ? parseFloat(f.minConversions) : NaN;
  if (!isNaN(minConv)) result = result.filter((r) => r.conversions >= minConv);

  return result;
}

// ---------------------------------------------------------------------------
// Shared table cell / header
// ---------------------------------------------------------------------------

function Td({ children, align, className }: { children: React.ReactNode; align?: "left" | "right"; className?: string }) {
  return (
    <td className={cn("whitespace-nowrap px-3 py-2.5 text-[12.5px]", align === "right" ? "text-right font-mono" : "text-left", className)}>
      {children}
    </td>
  );
}

function SortableHeader({
  label,
  colKey,
  align,
  sort,
  onSort,
}: {
  label: string;
  colKey: string;
  align?: "left" | "right";
  sort: SortState | null;
  onSort: (key: string) => void;
}) {
  const isActive = sort?.key === colKey;
  const Icon = isActive ? (sort.dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;

  return (
    <th
      className={cn(
        "whitespace-nowrap px-3 py-2 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] cursor-pointer select-none transition-colors hover:text-foreground/70",
        align === "right" ? "text-right" : "text-left",
        isActive ? "text-amber-400/80" : "text-muted-foreground/50",
      )}
      onClick={() => onSort(colKey)}
    >
      <span className="inline-flex items-center gap-1">
        {label}
        <Icon className="size-3" />
      </span>
    </th>
  );
}

function StaticHeader({ label, align }: { label: string; align?: "left" | "right" }) {
  return (
    <th className={cn("whitespace-nowrap px-3 py-2 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground/50", align === "right" ? "text-right" : "text-left")}>
      {label}
    </th>
  );
}

// ---------------------------------------------------------------------------
// Filter bar inputs
// ---------------------------------------------------------------------------

const inputCn = "h-7 rounded-lg border border-[var(--glass-border)] bg-transparent px-2 font-mono text-[11px] text-foreground placeholder:text-muted-foreground/30 transition-colors focus:border-[var(--glass-highlight)] focus:outline-none";
const selectCn = "h-7 rounded-lg border border-[var(--glass-border)] bg-transparent px-1.5 font-mono text-[11px] text-foreground transition-colors focus:border-[var(--glass-highlight)] focus:outline-none cursor-pointer appearance-none";

function FilterBar({
  filters,
  onChange,
  onClear,
  totalCount,
  filteredCount,
  showActionFilter,
}: {
  filters: FilterValues;
  onChange: (patch: Partial<FilterValues>) => void;
  onClear: () => void;
  totalCount: number;
  filteredCount: number;
  showActionFilter?: boolean;
}) {
  const isDirty = !filtersAreEmpty(filters);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2 flex-wrap">
        <input
          type="text"
          placeholder="Search term, campaign, ad group, reason…"
          value={filters.text}
          onChange={(e) => onChange({ text: e.target.value })}
          className={cn(inputCn, "w-[240px]")}
        />
        <select
          value={filters.priority}
          onChange={(e) => onChange({ priority: e.target.value as FilterValues["priority"] })}
          className={selectCn}
        >
          <option value="all">All priorities</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        {showActionFilter && (
          <select
            value={filters.actionType}
            onChange={(e) => onChange({ actionType: e.target.value as FilterValues["actionType"] })}
            className={selectCn}
          >
            <option value="all">All actions</option>
            <option value="pause_keyword">Pause</option>
            <option value="remove_keyword">Remove</option>
            <option value="change_match_type">Change match</option>
          </select>
        )}
        <input type="number" placeholder="Min cost" value={filters.minCost} onChange={(e) => onChange({ minCost: e.target.value })} className={cn(inputCn, "w-[90px]")} min="0" step="0.01" />
        <input type="number" placeholder="Min clicks" value={filters.minClicks} onChange={(e) => onChange({ minClicks: e.target.value })} className={cn(inputCn, "w-[90px]")} min="0" step="1" />
        <input type="number" placeholder="Min impr." value={filters.minImpressions} onChange={(e) => onChange({ minImpressions: e.target.value })} className={cn(inputCn, "w-[90px]")} min="0" step="1" />
        <input type="number" placeholder="Min conv." value={filters.minConversions} onChange={(e) => onChange({ minConversions: e.target.value })} className={cn(inputCn, "w-[90px]")} min="0" step="1" />
        {isDirty && (
          <button onClick={onClear} className="inline-flex items-center gap-1 rounded-lg border border-[var(--glass-border)] bg-transparent px-2 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-[var(--glass-surface)] hover:text-foreground cursor-pointer">
            <X className="size-3" />
            Clear
          </button>
        )}
      </div>
      <span className="text-[11px] font-mono text-muted-foreground/40">
        {isDirty
          ? `Showing ${filteredCount} of ${totalCount} recommendations`
          : `${totalCount} recommendation${totalCount !== 1 ? "s" : ""}`}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Export bar
// ---------------------------------------------------------------------------

const exportBtnCn = "inline-flex items-center gap-1 rounded-lg border border-[var(--glass-border)] bg-transparent px-2.5 py-1 text-[10.5px] font-semibold text-muted-foreground transition-colors hover:bg-[var(--glass-surface)] hover:text-foreground cursor-pointer";

function ExportBar({
  columns,
  rows,
  filename,
}: {
  columns: ExportColumn[];
  rows: ExportRow[];
  filename: string;
}) {
  const doExport = useCallback(
    (format: "csv" | "excel" | "pdf") => {
      const opts = { columns, rows, filename };
      if (format === "csv") exportTableToCsv(opts);
      else if (format === "excel") exportTableToExcel(opts);
      else exportTableToPdf(opts);
    },
    [columns, rows, filename],
  );

  return (
    <div className="flex items-center gap-1.5">
      <Download className="size-3 text-muted-foreground/40" />
      <button className={exportBtnCn} onClick={() => doExport("csv")}>CSV</button>
      <button className={exportBtnCn} onClick={() => doExport("excel")}>Excel</button>
      <button className={exportBtnCn} onClick={() => doExport("pdf")}>PDF</button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Generic table shell
// ---------------------------------------------------------------------------

interface TableContext {
  dateRange: string;
  campaignLabel: string;
}

function useTableState(
  allRecs: Recommendation[],
  typeFilter: (r: Recommendation) => boolean,
  showActionFilter: boolean,
) {
  const baseRows = useMemo(() => allRecs.filter(typeFilter), [allRecs, typeFilter]);
  const [filters, setFilters] = useState<FilterValues>(EMPTY_FILTERS);
  const [sort, setSort] = useState<SortState | null>(null);

  const onFilterChange = useCallback((patch: Partial<FilterValues>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  const onClearFilters = useCallback(() => {
    setFilters(EMPTY_FILTERS);
  }, []);

  const onSort = useCallback((key: string) => {
    setSort((prev) => {
      if (prev?.key === key) {
        return prev.dir === "desc" ? { key, dir: "asc" } : null;
      }
      return { key, dir: "desc" };
    });
  }, []);

  const processed = useMemo(() => {
    let rows = applyFilters(baseRows, filters);
    if (sort) {
      rows = [...rows].sort((a, b) => compareRows(a, b, sort.key, sort.dir));
    }
    return rows;
  }, [baseRows, filters, sort]);

  return {
    baseRows,
    processed,
    filters,
    sort,
    onFilterChange,
    onClearFilters,
    onSort,
    showActionFilter,
  };
}

// ---------------------------------------------------------------------------
// A. Negative keywords table
// ---------------------------------------------------------------------------

const NEG_COLS: ColDef[] = [
  { key: "priority", label: "Priority", sortable: true, render: (r) => <PriorityBadge priority={r.priority} />, exportValue: (r) => r.priority },
  { key: "term", label: "Search term", sortable: true, render: (r) => <span className="max-w-[200px] truncate font-medium text-foreground block">{r.term}</span>, exportValue: (r) => r.term },
  { key: "campaignName", label: "Campaign", sortable: true, render: (r) => <span className="max-w-[150px] truncate text-muted-foreground block">{r.campaignName}</span>, exportValue: (r) => r.campaignName },
  { key: "adGroupName", label: "Ad group", sortable: true, render: (r) => <span className="max-w-[150px] truncate text-muted-foreground block">{r.adGroupName}</span>, exportValue: (r) => r.adGroupName },
  { key: "cost", label: "Cost", align: "right", sortable: true, render: (r) => fmtCurrency(r.cost), exportValue: (r) => r.cost },
  { key: "clicks", label: "Clicks", align: "right", sortable: true, render: (r) => fmt(r.clicks), exportValue: (r) => r.clicks },
  { key: "impressions", label: "Impr.", align: "right", sortable: true, render: (r) => fmt(r.impressions), exportValue: (r) => r.impressions },
  { key: "conversions", label: "Conv.", align: "right", sortable: true, render: (r) => fmt(r.conversions), exportValue: (r) => r.conversions },
  { key: "cpa", label: "CPA", align: "right", sortable: true, render: (r) => r.cpa !== null ? fmtCurrency(r.cpa) : "—", exportValue: (r) => r.cpa ?? "" },
  { key: "score", label: "Score", align: "right", sortable: true, render: (r) => <span className="text-muted-foreground/50">{r.score}</span>, exportValue: (r) => r.score },
  { key: "reason", label: "Reason", render: (r) => <span className="max-w-[260px] truncate text-muted-foreground text-[11.5px] block">{r.reason}</span>, exportValue: (r) => r.reason },
];

const negTypeFilter = (r: Recommendation) => r.type === "add_negative";

export function NegativeKeywordsTable({ recommendations, context }: { recommendations: Recommendation[]; context: TableContext }) {
  const { baseRows, processed, filters, sort, onFilterChange, onClearFilters, onSort } = useTableState(recommendations, negTypeFilter, false);

  const exportCols: ExportColumn[] = NEG_COLS.map((c) => ({ key: c.key, label: c.label }));
  const exportRows: ExportRow[] = processed.map((r) => {
    const row: ExportRow = {};
    for (const col of NEG_COLS) row[col.key] = col.exportValue(r);
    return row;
  });
  const filename = `negative-keywords_${context.campaignLabel}_${context.dateRange}`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="text-[15px] font-[650] tracking-tight text-destructive">
          Negative keywords to add
        </h3>
        {processed.length > 0 && <ExportBar columns={exportCols} rows={exportRows} filename={filename} />}
      </div>
      <FilterBar filters={filters} onChange={onFilterChange} onClear={onClearFilters} totalCount={baseRows.length} filteredCount={processed.length} />
      <div className="overflow-x-auto rounded-[14px] border border-[var(--glass-border)]">
        <table className="w-full min-w-[900px]">
          <thead>
            <tr className="border-b border-[var(--glass-border)] bg-[var(--glass-surface)]">
              {NEG_COLS.map((col) =>
                col.sortable
                  ? <SortableHeader key={col.key} label={col.label} colKey={col.key} align={col.align} sort={sort} onSort={onSort} />
                  : <StaticHeader key={col.key} label={col.label} align={col.align} />,
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--glass-border)]">
            {processed.length === 0 && (
              <tr><td colSpan={NEG_COLS.length} className="px-3 py-8 text-center text-[13px] text-muted-foreground/50">
                {baseRows.length === 0 ? "No negative keyword candidates found." : "No recommendations match your filters."}
              </td></tr>
            )}
            {processed.map((r, i) => (
              <tr key={i} className="transition-colors hover:bg-[var(--glass-surface)]">
                {NEG_COLS.map((col) => <Td key={col.key} align={col.align}>{col.render(r)}</Td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// A2. Review search terms table
// ---------------------------------------------------------------------------

const REVIEW_COLS: ColDef[] = [
  { key: "priority", label: "Priority", sortable: true, render: (r) => <PriorityBadge priority={r.priority} />, exportValue: (r) => r.priority },
  { key: "term", label: "Search term", sortable: true, render: (r) => <span className="max-w-[200px] truncate font-medium text-foreground block">{r.term}</span>, exportValue: (r) => r.term },
  { key: "campaignName", label: "Campaign", sortable: true, render: (r) => <span className="max-w-[150px] truncate text-muted-foreground block">{r.campaignName}</span>, exportValue: (r) => r.campaignName },
  { key: "adGroupName", label: "Ad group", sortable: true, render: (r) => <span className="max-w-[150px] truncate text-muted-foreground block">{r.adGroupName}</span>, exportValue: (r) => r.adGroupName },
  { key: "cost", label: "Cost", align: "right", sortable: true, render: (r) => fmtCurrency(r.cost), exportValue: (r) => r.cost },
  { key: "clicks", label: "Clicks", align: "right", sortable: true, render: (r) => fmt(r.clicks), exportValue: (r) => r.clicks },
  { key: "impressions", label: "Impr.", align: "right", sortable: true, render: (r) => fmt(r.impressions), exportValue: (r) => r.impressions },
  { key: "conversions", label: "Conv.", align: "right", sortable: true, render: (r) => fmt(r.conversions), exportValue: (r) => r.conversions },
  { key: "score", label: "Score", align: "right", sortable: true, render: (r) => <span className="text-muted-foreground/50">{r.score}</span>, exportValue: (r) => r.score },
  { key: "reason", label: "Reason", render: (r) => <span className="max-w-[300px] truncate text-muted-foreground text-[11.5px] block">{r.reason}</span>, exportValue: (r) => r.reason },
];

const reviewTypeFilter = (r: Recommendation) => r.type === "review_search_term";

export function ReviewSearchTermTable({ recommendations, context }: { recommendations: Recommendation[]; context: TableContext }) {
  const { baseRows, processed, filters, sort, onFilterChange, onClearFilters, onSort } = useTableState(recommendations, reviewTypeFilter, false);

  const exportCols: ExportColumn[] = REVIEW_COLS.map((c) => ({ key: c.key, label: c.label }));
  const exportRows: ExportRow[] = processed.map((r) => {
    const row: ExportRow = {};
    for (const col of REVIEW_COLS) row[col.key] = col.exportValue(r);
    return row;
  });
  const filename = `review-search-terms_${context.campaignLabel}_${context.dateRange}`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="text-[15px] font-[650] tracking-tight text-orange-400">
          Search terms to review
        </h3>
        {processed.length > 0 && <ExportBar columns={exportCols} rows={exportRows} filename={filename} />}
      </div>
      <FilterBar filters={filters} onChange={onFilterChange} onClear={onClearFilters} totalCount={baseRows.length} filteredCount={processed.length} />
      <div className="overflow-x-auto rounded-[14px] border border-[var(--glass-border)]">
        <table className="w-full min-w-[900px]">
          <thead>
            <tr className="border-b border-[var(--glass-border)] bg-[var(--glass-surface)]">
              {REVIEW_COLS.map((col) =>
                col.sortable
                  ? <SortableHeader key={col.key} label={col.label} colKey={col.key} align={col.align} sort={sort} onSort={onSort} />
                  : <StaticHeader key={col.key} label={col.label} align={col.align} />,
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--glass-border)]">
            {processed.length === 0 && (
              <tr><td colSpan={REVIEW_COLS.length} className="px-3 py-8 text-center text-[13px] text-muted-foreground/50">
                {baseRows.length === 0 ? "No search terms flagged for review." : "No recommendations match your filters."}
              </td></tr>
            )}
            {processed.map((r, i) => (
              <tr key={i} className="transition-colors hover:bg-[var(--glass-surface)]">
                {REVIEW_COLS.map((col) => <Td key={col.key} align={col.align}>{col.render(r)}</Td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// B. Add as keyword table
// ---------------------------------------------------------------------------

const ADD_COLS: ColDef[] = [
  { key: "priority", label: "Priority", sortable: true, render: (r) => <PriorityBadge priority={r.priority} />, exportValue: (r) => r.priority },
  { key: "term", label: "Search term", sortable: true, render: (r) => <span className="max-w-[200px] truncate font-medium text-foreground block">{r.term}</span>, exportValue: (r) => r.term },
  { key: "campaignName", label: "Campaign", sortable: true, render: (r) => <span className="max-w-[150px] truncate text-muted-foreground block">{r.campaignName}</span>, exportValue: (r) => r.campaignName },
  { key: "adGroupName", label: "Ad group", sortable: true, render: (r) => <span className="max-w-[150px] truncate text-muted-foreground block">{r.adGroupName}</span>, exportValue: (r) => r.adGroupName },
  { key: "matchType", label: "Match type", render: () => <span className="font-mono text-[11px] text-blue-400">Exact</span>, exportValue: () => "Exact" },
  { key: "cost", label: "Cost", align: "right", sortable: true, render: (r) => fmtCurrency(r.cost), exportValue: (r) => r.cost },
  { key: "clicks", label: "Clicks", align: "right", sortable: true, render: (r) => fmt(r.clicks), exportValue: (r) => r.clicks },
  { key: "ctr", label: "CTR", align: "right", sortable: true, render: (r) => fmtPct(r.ctr), exportValue: (r) => +(r.ctr * 100).toFixed(2) },
  { key: "conversions", label: "Conv.", align: "right", sortable: true, render: (r) => fmt(r.conversions), exportValue: (r) => r.conversions },
  { key: "cpa", label: "CPA", align: "right", sortable: true, render: (r) => r.cpa !== null ? fmtCurrency(r.cpa) : "—", exportValue: (r) => r.cpa ?? "" },
  { key: "score", label: "Score", align: "right", sortable: true, render: (r) => <span className="text-muted-foreground/50">{r.score}</span>, exportValue: (r) => r.score },
  { key: "reason", label: "Reason", render: (r) => <span className="max-w-[260px] truncate text-muted-foreground text-[11.5px] block">{r.reason}</span>, exportValue: (r) => r.reason },
];

const addTypeFilter = (r: Recommendation) => r.type === "add_as_keyword";

export function AddAsKeywordTable({ recommendations, context }: { recommendations: Recommendation[]; context: TableContext }) {
  const { baseRows, processed, filters, sort, onFilterChange, onClearFilters, onSort } = useTableState(recommendations, addTypeFilter, false);

  const exportCols: ExportColumn[] = ADD_COLS.map((c) => ({ key: c.key, label: c.label }));
  const exportRows: ExportRow[] = processed.map((r) => {
    const row: ExportRow = {};
    for (const col of ADD_COLS) row[col.key] = col.exportValue(r);
    return row;
  });
  const filename = `add-as-keyword_${context.campaignLabel}_${context.dateRange}`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="text-[15px] font-[650] tracking-tight text-emerald-400">
          Search terms to add as keywords
        </h3>
        {processed.length > 0 && <ExportBar columns={exportCols} rows={exportRows} filename={filename} />}
      </div>
      <FilterBar filters={filters} onChange={onFilterChange} onClear={onClearFilters} totalCount={baseRows.length} filteredCount={processed.length} />
      <div className="overflow-x-auto rounded-[14px] border border-[var(--glass-border)]">
        <table className="w-full min-w-[950px]">
          <thead>
            <tr className="border-b border-[var(--glass-border)] bg-[var(--glass-surface)]">
              {ADD_COLS.map((col) =>
                col.sortable
                  ? <SortableHeader key={col.key} label={col.label} colKey={col.key} align={col.align} sort={sort} onSort={onSort} />
                  : <StaticHeader key={col.key} label={col.label} align={col.align} />,
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--glass-border)]">
            {processed.length === 0 && (
              <tr><td colSpan={ADD_COLS.length} className="px-3 py-8 text-center text-[13px] text-muted-foreground/50">
                {baseRows.length === 0 ? "No search terms to add as keywords." : "No recommendations match your filters."}
              </td></tr>
            )}
            {processed.map((r, i) => (
              <tr key={i} className="transition-colors hover:bg-[var(--glass-surface)]">
                {ADD_COLS.map((col) => <Td key={col.key} align={col.align}>{col.render(r)}</Td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// C. Keyword changes table
// ---------------------------------------------------------------------------

const KW_COLS: ColDef[] = [
  { key: "type", label: "Action", sortable: true, render: (r) => <ActionBadge type={r.type} />, exportValue: (r) => ACTION_LABELS[r.type] },
  { key: "priority", label: "Priority", sortable: true, render: (r) => <PriorityBadge priority={r.priority} />, exportValue: (r) => r.priority },
  { key: "term", label: "Keyword", sortable: true, render: (r) => <span className="max-w-[180px] truncate font-medium text-foreground block">{r.term}</span>, exportValue: (r) => r.term },
  { key: "campaignName", label: "Campaign", sortable: true, render: (r) => <span className="max-w-[140px] truncate text-muted-foreground block">{r.campaignName}</span>, exportValue: (r) => r.campaignName },
  { key: "adGroupName", label: "Ad group", sortable: true, render: (r) => <span className="max-w-[140px] truncate text-muted-foreground block">{r.adGroupName}</span>, exportValue: (r) => r.adGroupName },
  { key: "currentMatch", label: "Current", render: (r) => <span className="font-mono text-[11px] text-muted-foreground">{r.matchType}</span>, exportValue: (r) => r.matchType },
  { key: "suggestedMatch", label: "Suggested", render: (r) => r.suggestedMatchType ? <span className="font-mono text-[11px] text-blue-400">{r.suggestedMatchType}</span> : <span className="text-muted-foreground/30">—</span>, exportValue: (r) => r.suggestedMatchType ?? "" },
  { key: "cost", label: "Cost", align: "right", sortable: true, render: (r) => fmtCurrency(r.cost), exportValue: (r) => r.cost },
  { key: "clicks", label: "Clicks", align: "right", sortable: true, render: (r) => fmt(r.clicks), exportValue: (r) => r.clicks },
  { key: "impressions", label: "Impr.", align: "right", sortable: true, render: (r) => fmt(r.impressions), exportValue: (r) => r.impressions },
  { key: "conversions", label: "Conv.", align: "right", sortable: true, render: (r) => fmt(r.conversions), exportValue: (r) => r.conversions },
  { key: "score", label: "Score", align: "right", sortable: true, render: (r) => <span className="text-muted-foreground/50">{r.score}</span>, exportValue: (r) => r.score },
  { key: "reason", label: "Reason", render: (r) => <span className="max-w-[240px] truncate text-muted-foreground text-[11.5px] block">{r.reason}</span>, exportValue: (r) => r.reason },
];

const kwTypeFilter = (r: Recommendation) => r.type === "pause_keyword" || r.type === "remove_keyword" || r.type === "change_match_type";

export function KeywordChangesTable({ recommendations, context }: { recommendations: Recommendation[]; context: TableContext }) {
  const { baseRows, processed, filters, sort, onFilterChange, onClearFilters, onSort, showActionFilter } = useTableState(recommendations, kwTypeFilter, true);

  const exportCols: ExportColumn[] = KW_COLS.map((c) => ({ key: c.key, label: c.label }));
  const exportRows: ExportRow[] = processed.map((r) => {
    const row: ExportRow = {};
    for (const col of KW_COLS) row[col.key] = col.exportValue(r);
    return row;
  });
  const filename = `keyword-changes_${context.campaignLabel}_${context.dateRange}`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="text-[15px] font-[650] tracking-tight text-amber-400">
          Keywords to pause, remove, or change
        </h3>
        {processed.length > 0 && <ExportBar columns={exportCols} rows={exportRows} filename={filename} />}
      </div>
      <FilterBar filters={filters} onChange={onFilterChange} onClear={onClearFilters} totalCount={baseRows.length} filteredCount={processed.length} showActionFilter={showActionFilter} />
      <div className="overflow-x-auto rounded-[14px] border border-[var(--glass-border)]">
        <table className="w-full min-w-[1050px]">
          <thead>
            <tr className="border-b border-[var(--glass-border)] bg-[var(--glass-surface)]">
              {KW_COLS.map((col) =>
                col.sortable
                  ? <SortableHeader key={col.key} label={col.label} colKey={col.key} align={col.align} sort={sort} onSort={onSort} />
                  : <StaticHeader key={col.key} label={col.label} align={col.align} />,
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--glass-border)]">
            {processed.length === 0 && (
              <tr><td colSpan={KW_COLS.length} className="px-3 py-8 text-center text-[13px] text-muted-foreground/50">
                {baseRows.length === 0 ? "No keyword changes recommended." : "No recommendations match your filters."}
              </td></tr>
            )}
            {processed.map((r, i) => (
              <tr key={i} className="transition-colors hover:bg-[var(--glass-surface)]">
                {KW_COLS.map((col) => <Td key={col.key} align={col.align}>{col.render(r)}</Td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
