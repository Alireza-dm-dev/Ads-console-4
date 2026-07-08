"use client";

import { useMemo, useState, useCallback, useRef, useEffect } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Download, Filter, X, Sparkles } from "lucide-react";

import { cn } from "@/lib/utils";
import type { QueryComparisonRow } from "../mock-data";
import {
  exportTableToCsv,
  exportTableToExcel,
  exportTableToPdf,
  type ExportColumn,
  type ExportRow,
} from "../utils/export-table";

type SortDirection = "asc" | "desc";
type ExportFormat = "csv" | "excel" | "pdf";

type TextOp = "includes" | "excludes" | "equals" | "not_equals";
type NumOp = "gt" | "lt" | "eq" | "gte" | "lte";

interface TextFilter { kind: "text"; op: TextOp; value: string }
interface NumFilter { kind: "num"; op: NumOp; value: number }
type ColumnFilter = TextFilter | NumFilter;

type FilterState = Record<string, ColumnFilter | undefined>;

interface ColumnDef {
  key: string;
  label: string;
  align?: "left" | "right";
  sortable?: boolean;
  filterKind?: "text" | "num";
}

const columns: ColumnDef[] = [
  { key: "keyword", label: "Keyword", sortable: true, filterKind: "text" },
  { key: "source", label: "Source", sortable: true, filterKind: "text" },
  { key: "recommendedAction", label: "AI Insight Action" },
  { key: "organicClicks", label: "SC Clicks", align: "right", sortable: true, filterKind: "num" },
  { key: "organicImpressions", label: "SC Impressions", align: "right", sortable: true, filterKind: "num" },
  { key: "organicCtr", label: "SC CTR", align: "right", sortable: true, filterKind: "num" },
  { key: "adsClicks", label: "Ads Clicks", align: "right", sortable: true, filterKind: "num" },
  { key: "matchType", label: "Match Type", filterKind: "text" },
  { key: "cost", label: "Cost", align: "right", sortable: true, filterKind: "num" },
];

const exportColumns: ExportColumn[] = columns.map((col) => ({ key: col.key, label: col.label }));

const TEXT_OPS: { value: TextOp; label: string }[] = [
  { value: "includes", label: "includes" },
  { value: "excludes", label: "excludes" },
  { value: "equals", label: "equals" },
  { value: "not_equals", label: "not equals" },
];

const NUM_OPS: { value: NumOp; label: string }[] = [
  { value: "gt", label: ">" },
  { value: "gte", label: ">=" },
  { value: "lt", label: "<" },
  { value: "lte", label: "<=" },
  { value: "eq", label: "=" },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function deriveKeyword(row: QueryComparisonRow): string {
  const hasTerm = row.searchTerm !== "—";
  const hasQuery = row.organicQuery !== "—";
  if (hasTerm && hasQuery) return row.searchTerm;
  if (hasTerm) return row.searchTerm;
  return row.organicQuery;
}

function deriveSource(row: QueryComparisonRow): string {
  const hasTerm = row.searchTerm !== "—";
  const hasQuery = row.organicQuery !== "—";
  if (hasTerm && hasQuery) return "Both";
  if (hasTerm) return "Google Ads";
  return "Search Console";
}

// ---------------------------------------------------------------------------
// Branded keyword detection — derived from the active brand name, not hardcoded
// ---------------------------------------------------------------------------

const GENERIC_STOPWORDS = new Set([
  "clinic", "centre", "center", "agency", "marketing", "service", "services",
  "company", "group", "ltd", "limited", "inc", "llc", "co", "the", "and", "of",
  "for", "a", "an", "in", "on", "at", "to", "by", "with",
]);

function buildBrandTerms(brandName: string): string[] {
  const normalized = brandName.toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const words = normalized.split(" ").filter((w) => !GENERIC_STOPWORDS.has(w));
  const terms = new Set<string>();
  terms.add(normalized);
  terms.add(normalized.replace(/\s/g, ""));
  for (let len = words.length; len >= 2; len--) {
    for (let start = 0; start <= words.length - len; start++) {
      const phrase = words.slice(start, start + len).join(" ");
      if (phrase.length >= 4) terms.add(phrase);
    }
  }
  if (words.length === 1 && words[0].length >= 3) {
    terms.add(words[0]);
  }
  return Array.from(terms);
}

function isBrandedKeyword(keyword: string, brandTerms: string[]): boolean {
  const kw = keyword.toLowerCase();
  return brandTerms.some((term) => kw.includes(term));
}

type BrandFilter = "all" | "branded" | "non_branded";

function parseNumeric(value: string): number {
  if (value === "—" || value === "") return NaN;
  return parseFloat(value.replace(/[$,%]/g, "").replace(/,/g, ""));
}

function compareCells(a: string, b: string, direction: SortDirection): number {
  const numA = parseNumeric(a);
  const numB = parseNumeric(b);
  const bothNumeric = isFinite(numA) && isFinite(numB);
  let result: number;
  if (bothNumeric) {
    result = numA - numB;
  } else {
    if (isFinite(numA) && !isFinite(numB)) result = -1;
    else if (!isFinite(numA) && isFinite(numB)) result = 1;
    else result = a.localeCompare(b, undefined, { sensitivity: "base" });
  }
  return direction === "asc" ? result : -result;
}

function matchesTextFilter(cellValue: string, f: TextFilter): boolean {
  const cell = cellValue.toLowerCase();
  const val = f.value.toLowerCase();
  switch (f.op) {
    case "includes": return cell.includes(val);
    case "excludes": return !cell.includes(val);
    case "equals": return cell === val;
    case "not_equals": return cell !== val;
  }
}

function matchesNumFilter(cellValue: string, f: NumFilter): boolean {
  const n = parseNumeric(cellValue);
  if (!isFinite(n)) return false;
  switch (f.op) {
    case "gt": return n > f.value;
    case "lt": return n < f.value;
    case "eq": return n === f.value;
    case "gte": return n >= f.value;
    case "lte": return n <= f.value;
  }
}

function matchesFilter(cellValue: string, f: ColumnFilter): boolean {
  if (f.kind === "text") {
    if (!f.value) return true;
    return matchesTextFilter(cellValue, f);
  }
  return matchesNumFilter(cellValue, f);
}

const sourceBadgeClassName: Record<string, string> = {
  "Google Ads": "border-blue-400/30 bg-blue-400/10 text-blue-400",
  "Search Console": "border-emerald-400/30 bg-emerald-400/10 text-emerald-400",
  Both: "border-violet-400/30 bg-violet-400/10 text-violet-400",
};

const exportFns: Record<ExportFormat, typeof exportTableToCsv> = {
  csv: exportTableToCsv,
  excel: exportTableToExcel,
  pdf: exportTableToPdf,
};

const selectClass = cn(
  "h-7 rounded border border-[var(--glass-border)] bg-[var(--glass-surface)]",
  "px-1.5 text-xs text-foreground/85 outline-none focus:border-[var(--glass-highlight)]",
);
const inputClass = cn(
  "h-7 w-full rounded border border-[var(--glass-border)] bg-[var(--glass-surface)]",
  "px-2 text-xs text-foreground/85 outline-none placeholder:text-muted-foreground/50",
  "focus:border-[var(--glass-highlight)]",
);

// ---------------------------------------------------------------------------
// ColumnFilterPanel — renders inline below the header cell
// ---------------------------------------------------------------------------

function ColumnFilterPanel({
  col,
  filter,
  onApply,
  onClear,
  onClose,
}: {
  col: ColumnDef;
  filter: ColumnFilter | undefined;
  onApply: (f: ColumnFilter) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [onClose]);

  if (col.filterKind === "num") {
    const cur = filter?.kind === "num" ? filter : undefined;
    const [op, setOp] = useState<NumOp>(cur?.op ?? "gte");
    const [val, setVal] = useState(cur?.value?.toString() ?? "");

    return (
      <div ref={ref} className="absolute left-0 top-full z-50 mt-1 flex flex-col gap-2 rounded-lg border border-[var(--glass-border)] bg-[oklch(0.16_0_0)] p-2.5 shadow-lg min-w-[11rem]"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-1.5">
          <select value={op} onChange={(e) => setOp(e.target.value as NumOp)} className={selectClass}>
            {NUM_OPS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <input type="number" value={val} onChange={(e) => setVal(e.target.value)} placeholder="value" className={cn(inputClass, "w-20 tabular-nums")} />
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => { const n = parseFloat(val); if (isFinite(n)) { onApply({ kind: "num", op, value: n }); onClose(); } }}
            className="h-6 flex-1 rounded bg-foreground/10 text-xs text-foreground hover:bg-foreground/20 transition-colors cursor-pointer">Apply</button>
          <button type="button" onClick={() => { onClear(); onClose(); }}
            className="h-6 flex-1 rounded bg-foreground/5 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer">Clear</button>
        </div>
      </div>
    );
  }

  // Text filter
  const cur = filter?.kind === "text" ? filter : undefined;
  const [op, setOp] = useState<TextOp>(cur?.op ?? "includes");
  const [val, setVal] = useState(cur?.value ?? "");

  return (
    <div ref={ref} className="absolute left-0 top-full z-50 mt-1 flex flex-col gap-2 rounded-lg border border-[var(--glass-border)] bg-[oklch(0.16_0_0)] p-2.5 shadow-lg min-w-[13rem]"
      onClick={(e) => e.stopPropagation()}>
      <select value={op} onChange={(e) => setOp(e.target.value as TextOp)} className={selectClass}>
        {TEXT_OPS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <input type="text" value={val} onChange={(e) => setVal(e.target.value)} placeholder="filter value…" className={inputClass} />
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={() => { onApply({ kind: "text", op, value: val }); onClose(); }}
          className="h-6 flex-1 rounded bg-foreground/10 text-xs text-foreground hover:bg-foreground/20 transition-colors cursor-pointer">Apply</button>
        <button type="button" onClick={() => { onClear(); onClose(); }}
          className="h-6 flex-1 rounded bg-foreground/5 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer">Clear</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function QueryComparisonPreview({
  title,
  description,
  rows,
  brandName,
}: {
  title: string;
  description: string;
  rows: QueryComparisonRow[];
  brandName?: string;
}) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("csv");
  const [exportRowCount, setExportRowCount] = useState("");
  const [filters, setFilters] = useState<FilterState>({});
  const [openFilterCol, setOpenFilterCol] = useState<string | null>(null);
  const [brandFilter, setBrandFilter] = useState<BrandFilter>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [expandedInsightId, setExpandedInsightId] = useState<string | null>(null);

  const brandTerms = useMemo(() => brandName ? buildBrandTerms(brandName) : [], [brandName]);

  const activeFilterCount = Object.values(filters).filter(Boolean).length + (brandFilter !== "all" ? 1 : 0);

  function setColumnFilter(key: string, f: ColumnFilter | undefined) {
    setFilters((prev) => ({ ...prev, [key]: f }));
  }

  function clearAllFilters() {
    setFilters({});
    setBrandFilter("all");
  }

  const derivedRows = useMemo(
    () => rows.map((row) => ({ ...row, keyword: deriveKeyword(row), source: deriveSource(row) })),
    [rows],
  );

  const filteredRows = useMemo(() => {
    const activeFilters = Object.entries(filters).filter((e): e is [string, ColumnFilter] => e[1] != null);
    return derivedRows.filter((row) => {
      if (brandFilter !== "all" && brandTerms.length > 0) {
        const branded = isBrandedKeyword(row.keyword, brandTerms);
        if (brandFilter === "branded" && !branded) return false;
        if (brandFilter === "non_branded" && branded) return false;
      }
      return activeFilters.every(([key, f]) => {
        const cellValue = String(row[key as keyof typeof row] ?? "");
        return matchesFilter(cellValue, f);
      });
    });
  }, [derivedRows, filters, brandFilter, brandTerms]);

  const sortedRows = useMemo(() => {
    if (!sortKey) return filteredRows;
    return [...filteredRows].sort((a, b) => {
      const valA = String(a[sortKey as keyof typeof a] ?? "");
      const valB = String(b[sortKey as keyof typeof b] ?? "");
      return compareCells(valA, valB, sortDirection);
    });
  }, [filteredRows, sortKey, sortDirection]);

  useEffect(() => { setPage(1); setExpandedInsightId(null); }, [filters, brandFilter, pageSize]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);

  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, currentPage, pageSize]);

  function handleSort(key: string) {
    if (sortKey === key) {
      setSortDirection((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection("asc");
    }
  }

  const handleExport = useCallback(() => {
    const parsed = parseInt(exportRowCount, 10);
    const maxRows = Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
    exportFns[exportFormat]({
      columns: exportColumns,
      rows: sortedRows as ExportRow[],
      filename: "query-comparison-export",
      maxRows,
    });
  }, [exportFormat, exportRowCount, sortedRows]);

  return (
    <article className="flex h-full flex-col gap-4 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface-strong)] p-4 shadow-[0_16px_40px_-20px_var(--glass-shadow)] backdrop-blur-xl ring-1 ring-inset ring-[var(--glass-highlight)]/40 sm:p-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-2">
          <div>
            <h3 className="text-base font-semibold text-foreground">{title}</h3>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
          {brandTerms.length > 0 && (
            <div className="flex rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface)] p-0.5 w-fit">
              {([["all", "All"], ["branded", "Branded"], ["non_branded", "Non-branded"]] as const).map(([val, label]) => (
                <button key={val} type="button" onClick={() => setBrandFilter(val)}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                    brandFilter === val ? "bg-foreground/15 text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}>
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeFilterCount > 0 && (
            <button type="button" onClick={clearAllFilters}
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-lg",
                "border border-amber-500/30 bg-amber-500/10",
                "px-2.5 text-xs text-amber-400",
                "hover:bg-amber-500/20 transition-colors cursor-pointer",
              )}>
              <X className="size-3" />
              Clear {activeFilterCount} filter{activeFilterCount > 1 ? "s" : ""}
            </button>
          )}
          <select value={exportFormat} onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
            className={cn("h-8 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface)]", "px-2 text-xs text-foreground/85 outline-none", "focus:border-[var(--glass-highlight)]")}>
            <option value="csv">CSV</option>
            <option value="excel">Excel</option>
            <option value="pdf">PDF</option>
          </select>
          <input type="number" min={1} placeholder="Rows" value={exportRowCount} onChange={(e) => setExportRowCount(e.target.value)}
            className={cn("h-8 w-20 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface)]", "px-2 text-xs text-foreground/85 outline-none tabular-nums", "placeholder:text-muted-foreground/50", "focus:border-[var(--glass-highlight)]")} />
          <button type="button" onClick={handleExport}
            className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg", "border border-[var(--glass-border)] bg-[var(--glass-surface)]", "px-3 text-xs font-medium text-foreground/85", "hover:bg-[var(--glass-surface-strong)] hover:border-[var(--glass-highlight)]", "transition-colors cursor-pointer")}>
            <Download className="size-3.5" />
            Export
          </button>
        </div>
      </header>

      <div className="overflow-x-auto rounded-xl border border-[var(--glass-border)]">
        <table className="w-full min-w-[64rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-[var(--glass-border)] bg-[var(--glass-surface)] text-left text-xs tracking-wide text-muted-foreground uppercase">
              {columns.map((col) => {
                const hasFilter = !!filters[col.key];
                const isFilterOpen = openFilterCol === col.key;
                return (
                  <th key={col.key} scope="col"
                    className={cn("relative px-3 py-2.5 font-medium whitespace-nowrap", col.align === "right" && "text-right")}>
                    <span className={cn("inline-flex items-center gap-1", col.align === "right" && "justify-end")}>
                      <span className={cn(col.sortable && "cursor-pointer select-none hover:text-foreground transition-colors")}
                        onClick={col.sortable ? () => handleSort(col.key) : undefined}>
                        {col.label}
                      </span>
                      {col.sortable && (
                        <span className="inline-flex size-4 shrink-0 items-center justify-center cursor-pointer"
                          onClick={() => handleSort(col.key)}>
                          {sortKey === col.key ? (
                            sortDirection === "asc" ? <ArrowUp className="size-3.5 text-foreground" /> : <ArrowDown className="size-3.5 text-foreground" />
                          ) : (
                            <ArrowUpDown className="size-3 opacity-40" />
                          )}
                        </span>
                      )}
                      {col.filterKind && (
                        <button type="button"
                          onClick={(e) => { e.stopPropagation(); setOpenFilterCol(isFilterOpen ? null : col.key); }}
                          className={cn(
                            "inline-flex size-5 shrink-0 items-center justify-center rounded transition-colors cursor-pointer",
                            hasFilter ? "text-amber-400 bg-amber-400/15" : "text-muted-foreground/40 hover:text-foreground hover:bg-foreground/10",
                          )}>
                          <Filter className="size-3" />
                        </button>
                      )}
                    </span>
                    {col.filterKind && isFilterOpen && (
                      <ColumnFilterPanel
                        col={col}
                        filter={filters[col.key]}
                        onApply={(f) => setColumnFilter(col.key, f)}
                        onClear={() => setColumnFilter(col.key, undefined)}
                        onClose={() => setOpenFilterCol(null)}
                      />
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sortedRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-3 py-10 text-center text-sm text-muted-foreground">
                  No keywords match your filters. Try clearing filters or adjusting the conditions.
                </td>
              </tr>
            ) : (
              paginatedRows.map((row) => {
                const isInsightExpanded = expandedInsightId === row.id;
                return (
                  <tr key={row.id} className="border-b border-[var(--glass-border)] odd:bg-white/[0.02] last:border-0">
                    {columns.map((col) => {
                      const value = String(row[col.key as keyof typeof row] ?? "");

                      if (col.key === "source") {
                        return (
                          <td key={col.key} className="px-3 py-2.5">
                            <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap", sourceBadgeClassName[value])}>
                              {value}
                            </span>
                          </td>
                        );
                      }

                      if (col.key === "recommendedAction") {
                        return (
                          <td key={col.key} className="px-3 py-2.5 max-w-[16rem]">
                            <div className="flex items-start gap-1.5 text-foreground/70 text-xs leading-snug">
                              <Sparkles className="size-3.5 shrink-0 text-amber-400/80 mt-px" />
                              <div className="min-w-0">
                                <span className="line-clamp-2">{value}</span>
                                <button
                                  type="button"
                                  onClick={() => setExpandedInsightId(isInsightExpanded ? null : row.id)}
                                  className="mt-0.5 text-amber-400/80 hover:text-amber-400 text-[11px] cursor-pointer transition-colors"
                                >
                                  {isInsightExpanded ? "Close" : "View full"}
                                </button>
                              </div>
                            </div>
                          </td>
                        );
                      }

                      return (
                        <td key={col.key}
                          className={cn("px-3 py-2.5 text-foreground/85", col.align === "right" ? "text-right tabular-nums" : "min-w-[10rem]", col.key === "keyword" && "font-medium text-foreground")}>
                          {value}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {expandedInsightId && (() => {
        const expandedRow = sortedRows.find((r) => r.id === expandedInsightId);
        if (!expandedRow) return null;
        return (
          <div className="flex gap-3 items-start rounded-xl border border-amber-400/20 bg-amber-400/5 p-4">
            <Sparkles className="size-4 shrink-0 text-amber-400 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-foreground/50 mb-1">{expandedRow.keyword}</p>
              <p className="text-sm text-foreground/85 leading-relaxed">{expandedRow.recommendedAction}</p>
            </div>
            <button type="button" onClick={() => setExpandedInsightId(null)}
              className="shrink-0 text-muted-foreground hover:text-foreground transition-colors cursor-pointer">
              <X className="size-4" />
            </button>
          </div>
        );
      })()}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          Top organic keywords by clicks for the selected date range. Google Ads columns populate once Ads data is imported.
        </p>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs text-muted-foreground tabular-nums">
            {sortedRows.length === 0
              ? "0 keywords"
              : `Showing ${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, sortedRows.length)} of ${sortedRows.length} keywords`}
          </span>
          <div className="flex items-center gap-1">
            <button type="button" disabled={currentPage <= 1}
              onClick={() => { setPage((p) => p - 1); setExpandedInsightId(null); }}
              className={cn(
                "inline-flex size-7 items-center justify-center rounded-lg border border-[var(--glass-border)] transition-colors",
                currentPage <= 1 ? "opacity-30 cursor-not-allowed" : "bg-[var(--glass-surface)] hover:bg-[var(--glass-surface-strong)] cursor-pointer",
              )}>
              <ChevronLeft className="size-3.5" />
            </button>
            <span className="px-2 text-xs text-muted-foreground tabular-nums">{currentPage} / {totalPages}</span>
            <button type="button" disabled={currentPage >= totalPages}
              onClick={() => { setPage((p) => p + 1); setExpandedInsightId(null); }}
              className={cn(
                "inline-flex size-7 items-center justify-center rounded-lg border border-[var(--glass-border)] transition-colors",
                currentPage >= totalPages ? "opacity-30 cursor-not-allowed" : "bg-[var(--glass-surface)] hover:bg-[var(--glass-surface-strong)] cursor-pointer",
              )}>
              <ChevronRight className="size-3.5" />
            </button>
          </div>
          <select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}
            className={cn(
              "h-7 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface)]",
              "px-1.5 text-xs text-foreground/85 outline-none focus:border-[var(--glass-highlight)]",
            )}>
            <option value={12}>12 / page</option>
            <option value={24}>24 / page</option>
            <option value={50}>50 / page</option>
          </select>
        </div>
      </div>
    </article>
  );
}
