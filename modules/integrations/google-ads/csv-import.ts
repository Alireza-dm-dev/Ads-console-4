/**
 * Google Ads file parsers — CSV and XLSX/XLS.
 *
 * Handles real Google Ads UI exports which may include:
 * - A title row (e.g., "Campaign report")
 * - A date range row (e.g., "June 16, 2026 - June 22, 2026")
 * - Column headers that differ from the API (e.g., "Impr." not "Impressions")
 * - No row-level Date column (aggregate reports)
 * - No Campaign ID / Ad group ID columns
 *
 * Supports CSV, XLSX, and XLS. Spreadsheet files are converted to CSV text
 * via SheetJS before parsing, so all three formats share the same parser logic.
 */
import { createHash } from "node:crypto";
import * as XLSX from "xlsx";

// ---------------------------------------------------------------------------
// Spreadsheet → CSV converter
// ---------------------------------------------------------------------------

export function spreadsheetToCsvText(buffer: ArrayBuffer): string {
  const workbook = XLSX.read(buffer, { type: "array" });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) throw new Error("Spreadsheet file does not contain any sheets.");
  const sheet = workbook.Sheets[firstSheetName];
  if (!sheet) throw new Error("Could not read the first worksheet.");
  return XLSX.utils.sheet_to_csv(sheet);
}

// ---------------------------------------------------------------------------
// Exported types
// ---------------------------------------------------------------------------

export interface ParsedCampaignRow {
  date: string;
  campaignId: string;
  campaignName: string;
  campaignStatus: string;
  clicks: number;
  impressions: number;
  cost: number;
  conversions: number;
}

export interface ParsedSearchTermRow {
  date: string;
  searchTerm: string;
  campaignId: string;
  campaignName: string;
  adGroupId: string;
  adGroupName: string;
  matchType: string;
  clicks: number;
  impressions: number;
  cost: number;
  conversions: number;
}

export interface ParsedKeywordRow {
  date: string;
  keyword: string;
  campaignId: string;
  campaignName: string;
  adGroupId: string;
  adGroupName: string;
  matchType: string;
  clicks: number;
  impressions: number;
  cost: number;
  conversions: number;
  qualityScore?: number;
}

export type CsvParseResult<T> =
  | { ok: true; rows: T[]; warnings: string[] }
  | { ok: false; errors: string[]; warnings: string[] };

// ---------------------------------------------------------------------------
// Internal CSV helpers
// ---------------------------------------------------------------------------

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");

  for (const line of lines) {
    if (line.trim() === "") continue;

    const cells: string[] = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"') {
          if (i + 1 < line.length && line[i + 1] === '"') {
            current += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          current += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ",") {
          cells.push(current.trim());
          current = "";
        } else {
          current += ch;
        }
      }
    }
    cells.push(current.trim());
    rows.push(cells);
  }

  return rows;
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[^a-z0-9]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
}

const HEADER_ALIASES: Record<string, string[]> = {
  date: ["date", "day"],
  campaign_id: ["campaign_id"],
  campaign: ["campaign", "campaign_name"],
  campaign_status: ["campaign_status", "campaign_state", "status"],
  clicks: ["clicks"],
  impressions: ["impressions", "impr", "impr_"],
  cost: ["cost", "cost_micros", "spend", "amount_spent"],
  conversions: ["conversions", "conv", "conv_", "all_conv", "all_conv_"],
  ctr: ["ctr"],
  avg_cpc: ["avg_cpc", "average_cpc", "avg__cpc"],
  search_term: ["search_term", "search_query", "query"],
  ad_group_id: ["ad_group_id"],
  ad_group: ["ad_group", "ad_group_name"],
  match_type: ["match_type", "keyword_match_type"],
  keyword: ["keyword", "keyword_text"],
  quality_score: ["quality_score", "qual_score", "qs", "quality_score__hist_"],
  currency_code: ["currency_code", "currency"],
  campaign_type: ["campaign_type"],
  account: ["account"],
  added_excluded: ["added_excluded"],
  budget: ["budget"],
  conv_rate: ["conv_rate", "conv__rate"],
};

function resolveHeaders(headerRow: string[]): Record<string, number> {
  const normalized = headerRow.map(normalizeHeader);
  const mapping: Record<string, number> = {};
  for (const [canonical, aliases] of Object.entries(HEADER_ALIASES)) {
    for (const alias of aliases) {
      const idx = normalized.indexOf(alias);
      if (idx !== -1) {
        mapping[canonical] = idx;
        break;
      }
    }
  }
  return mapping;
}

const PERFORMANCE_COLUMNS = new Set(["clicks", "impressions", "cost", "conversions", "ctr", "avg_cpc"]);

function countKnownColumns(mapping: Record<string, number>): number {
  return Object.keys(mapping).length;
}

function countPerformanceColumns(mapping: Record<string, number>): number {
  return Object.keys(mapping).filter((k) => PERFORMANCE_COLUMNS.has(k)).length;
}

/**
 * Scans the first rows of the CSV and returns the index of the header row
 * (the one with the most recognized column names, requiring at least 3
 * performance columns like clicks/impressions/cost).
 */
function detectHeaderRow(rawRows: string[][]): { headerIndex: number; mapping: Record<string, number> } | null {
  const scanLimit = Math.min(rawRows.length, 10);
  let bestIndex = -1;
  let bestMapping: Record<string, number> = {};
  let bestScore = 0;

  for (let i = 0; i < scanLimit; i++) {
    const row = rawRows[i];
    if (row.length < 3) continue;
    const mapping = resolveHeaders(row);
    const perfCount = countPerformanceColumns(mapping);
    const totalCount = countKnownColumns(mapping);
    if (perfCount >= 2 && totalCount > bestScore) {
      bestScore = totalCount;
      bestIndex = i;
      bestMapping = mapping;
    }
  }

  if (bestIndex === -1) return null;
  return { headerIndex: bestIndex, mapping: bestMapping };
}

const MONTH_NAMES: Record<string, string> = {
  january: "01", february: "02", march: "03", april: "04", may: "05", june: "06",
  july: "07", august: "08", september: "09", october: "10", november: "11", december: "12",
  jan: "01", feb: "02", mar: "03", apr: "04", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
};

function parseLongDate(text: string): string | null {
  const m = text.trim().match(/^(\w+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (!m) return null;
  const month = MONTH_NAMES[m[1].toLowerCase()];
  if (!month) return null;
  return `${m[3]}-${month}-${m[2].padStart(2, "0")}`;
}

/**
 * Extracts a date range from preamble rows like "June 16, 2026 - June 22, 2026"
 * or "Jun 16, 2026 — Jun 22, 2026". Returns the end date as ISO string.
 */
function extractReportDateRange(rawRows: string[][], headerIndex: number): { startDate: string; endDate: string } | null {
  for (let i = 0; i < headerIndex; i++) {
    const candidates = [
      rawRows[i][0]?.trim(),
      rawRows[i].filter((c) => c.trim()).join(", ").trim(),
    ];
    for (const cellText of candidates) {
      if (!cellText) continue;
      const parts = cellText.split(/\s*[-–—]\s+/);
      if (parts.length >= 2) {
        const start = parseLongDate(parts[0].trim());
        const end = parseLongDate(parts[parts.length - 1].trim());
        if (start && end) return { startDate: start, endDate: end };
      }
    }
  }
  return null;
}

function parseDate(value: string, rowNum: number): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = new Date(`${trimmed}T00:00:00Z`);
    if (!isNaN(d.getTime())) return { ok: true, value: trimmed };
  }
  const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (slashMatch) {
    const iso = `${slashMatch[3]}-${slashMatch[1].padStart(2, "0")}-${slashMatch[2].padStart(2, "0")}`;
    const d = new Date(`${iso}T00:00:00Z`);
    if (!isNaN(d.getTime())) return { ok: true, value: iso };
  }
  const longDate = parseLongDate(trimmed);
  if (longDate) return { ok: true, value: longDate };
  return { ok: false, error: `Row ${rowNum}: invalid date "${trimmed}"` };
}

function parseInteger(value: string): number {
  const cleaned = value.replace(/[$,\s%]/g, "").replace(/—/g, "0");
  if (cleaned === "" || cleaned === "--") return 0;
  const n = parseInt(cleaned, 10);
  return isNaN(n) ? 0 : n;
}

function parseMoney(value: string): number {
  const cleaned = value.replace(/[$,\s]/g, "").replace(/—/g, "0");
  if (cleaned === "" || cleaned === "--") return 0;
  const n = parseFloat(cleaned);
  return isNaN(n) ? 0 : Math.round(n * 100) / 100;
}

function parseFloatMetric(value: string): number {
  const cleaned = value.replace(/[$,\s%]/g, "").replace(/—/g, "0");
  if (cleaned === "" || cleaned === "--") return 0;
  const n = parseFloat(cleaned);
  return isNaN(n) ? 0 : n;
}

function cellAt(row: string[], idx: number | undefined): string {
  if (idx === undefined) return "";
  return row[idx] ?? "";
}

function fallbackId(...parts: string[]): string {
  return "manual-" + createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 16);
}

function isTotalRow(row: string[]): boolean {
  const first = (row[0] ?? "").trim().toLowerCase();
  return first === "total" || first === "totals" || first.startsWith("total ");
}

/** Detects report summary/total rows that sneak in as entity names (e.g. "total: manager account"). */
export function isGoogleAdsTotalRowName(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return normalized.startsWith("total:");
}

const NO_HEADER_ERROR = "Could not detect a Google Ads header row. Make sure the file is exported from Google Ads as CSV and includes performance columns like Clicks, Impr., Cost, and Conversions.";

// ---------------------------------------------------------------------------
// Campaign CSV parser
// ---------------------------------------------------------------------------

const CAMPAIGN_REQUIRED = ["campaign", "clicks", "impressions", "cost", "conversions"];

export function parseGoogleAdsCampaignCsv(csvText: string): CsvParseResult<ParsedCampaignRow> {
  const warnings: string[] = [];
  const rawRows = parseCsvRows(csvText);
  if (rawRows.length === 0) return { ok: false, errors: ["CSV is empty."], warnings };

  const detected = detectHeaderRow(rawRows);
  if (!detected) return { ok: false, errors: [NO_HEADER_ERROR], warnings };

  const { headerIndex, mapping } = detected;
  const missing = CAMPAIGN_REQUIRED.filter((c) => mapping[c] === undefined);
  if (missing.length > 0) {
    return { ok: false, errors: [`Missing required columns: ${missing.join(", ")}. Detected headers (row ${headerIndex + 1}): ${rawRows[headerIndex].join(", ")}`], warnings };
  }

  const hasDate = mapping.date !== undefined;
  const dateRange = !hasDate ? extractReportDateRange(rawRows, headerIndex) : null;
  if (!hasDate && !dateRange) {
    return { ok: false, errors: ["No Date column found and no date range detected in the report header. Export with the Day segment or ensure the file has a date range row like 'June 16, 2026 - June 22, 2026'."], warnings };
  }
  if (!hasDate && dateRange) {
    warnings.push(`No Date column — using report end date ${dateRange.endDate} for all rows (aggregate report).`);
  }

  const errors: string[] = [];
  const rows: ParsedCampaignRow[] = [];

  for (let i = headerIndex + 1; i < rawRows.length; i++) {
    const raw = rawRows[i];
    const rowNum = i + 1;
    if (raw.every((c) => c.trim() === "")) continue;
    if (isTotalRow(raw)) continue;

    let date: string;
    if (hasDate) {
      const dr = parseDate(cellAt(raw, mapping.date), rowNum);
      if (!dr.ok) { errors.push(dr.error); continue; }
      date = dr.value;
    } else {
      date = dateRange!.endDate;
    }

    const campaignName = cellAt(raw, mapping.campaign).trim();
    if (!campaignName) continue;
    if (isGoogleAdsTotalRowName(campaignName)) continue;

    const campaignId = mapping.campaign_id !== undefined
      ? cellAt(raw, mapping.campaign_id).trim() || fallbackId(campaignName)
      : fallbackId(campaignName);

    rows.push({
      date,
      campaignId,
      campaignName,
      campaignStatus: cellAt(raw, mapping.campaign_status) || "ENABLED",
      clicks: parseInteger(cellAt(raw, mapping.clicks)),
      impressions: parseInteger(cellAt(raw, mapping.impressions)),
      cost: parseMoney(cellAt(raw, mapping.cost)),
      conversions: parseFloatMetric(cellAt(raw, mapping.conversions)),
    });
  }

  if (errors.length > 0) return { ok: false, errors, warnings };
  if (rows.length === 0) return { ok: false, errors: ["No valid data rows found after header."], warnings };
  warnings.push(`Parsed ${rows.length} campaign rows.`);
  return { ok: true, rows, warnings };
}

// ---------------------------------------------------------------------------
// Search Terms CSV parser
// ---------------------------------------------------------------------------

const SEARCH_TERMS_REQUIRED = ["search_term", "campaign", "clicks", "impressions", "cost", "conversions"];

export function parseGoogleAdsSearchTermsCsv(csvText: string): CsvParseResult<ParsedSearchTermRow> {
  const warnings: string[] = [];
  const rawRows = parseCsvRows(csvText);
  if (rawRows.length === 0) return { ok: false, errors: ["CSV is empty."], warnings };

  const detected = detectHeaderRow(rawRows);
  if (!detected) return { ok: false, errors: [NO_HEADER_ERROR], warnings };

  const { headerIndex, mapping } = detected;
  const missing = SEARCH_TERMS_REQUIRED.filter((c) => mapping[c] === undefined);
  if (missing.length > 0) {
    return { ok: false, errors: [`Missing required columns: ${missing.join(", ")}. Detected headers (row ${headerIndex + 1}): ${rawRows[headerIndex].join(", ")}`], warnings };
  }

  const hasDate = mapping.date !== undefined;
  const dateRange = !hasDate ? extractReportDateRange(rawRows, headerIndex) : null;
  if (!hasDate && !dateRange) {
    return { ok: false, errors: ["No Date column found and no date range detected in the report header."], warnings };
  }
  if (!hasDate && dateRange) {
    warnings.push(`No Date column — using report end date ${dateRange.endDate} for all rows (aggregate report).`);
  }

  const errors: string[] = [];
  const rows: ParsedSearchTermRow[] = [];

  for (let i = headerIndex + 1; i < rawRows.length; i++) {
    const raw = rawRows[i];
    const rowNum = i + 1;
    if (raw.every((c) => c.trim() === "")) continue;
    if (isTotalRow(raw)) continue;

    let date: string;
    if (hasDate) {
      const dr = parseDate(cellAt(raw, mapping.date), rowNum);
      if (!dr.ok) { errors.push(dr.error); continue; }
      date = dr.value;
    } else {
      date = dateRange!.endDate;
    }

    const searchTerm = cellAt(raw, mapping.search_term).trim();
    if (!searchTerm) continue;
    if (isGoogleAdsTotalRowName(searchTerm)) continue;

    const campaignName = cellAt(raw, mapping.campaign).trim() || "(unnamed)";
    if (isGoogleAdsTotalRowName(campaignName)) continue;
    const adGroupName = cellAt(raw, mapping.ad_group).trim() || "(unnamed)";
    const campaignId = mapping.campaign_id !== undefined
      ? cellAt(raw, mapping.campaign_id).trim() || fallbackId(campaignName)
      : fallbackId(campaignName);
    const adGroupId = mapping.ad_group_id !== undefined
      ? cellAt(raw, mapping.ad_group_id).trim() || fallbackId(adGroupName, campaignName)
      : fallbackId(adGroupName, campaignName);

    rows.push({
      date,
      searchTerm,
      campaignId,
      campaignName,
      adGroupId,
      adGroupName,
      matchType: cellAt(raw, mapping.match_type) || "—",
      clicks: parseInteger(cellAt(raw, mapping.clicks)),
      impressions: parseInteger(cellAt(raw, mapping.impressions)),
      cost: parseMoney(cellAt(raw, mapping.cost)),
      conversions: parseFloatMetric(cellAt(raw, mapping.conversions)),
    });
  }

  if (errors.length > 0) return { ok: false, errors, warnings };
  if (rows.length === 0) return { ok: false, errors: ["No valid data rows found after header."], warnings };
  warnings.push(`Parsed ${rows.length} search term rows.`);
  return { ok: true, rows, warnings };
}

// ---------------------------------------------------------------------------
// Keywords CSV parser
// ---------------------------------------------------------------------------

const KEYWORDS_REQUIRED = ["keyword", "campaign", "match_type", "clicks", "impressions", "cost", "conversions"];

export function parseGoogleAdsKeywordsCsv(csvText: string): CsvParseResult<ParsedKeywordRow> {
  const warnings: string[] = [];
  const rawRows = parseCsvRows(csvText);
  if (rawRows.length === 0) return { ok: false, errors: ["CSV is empty."], warnings };

  const detected = detectHeaderRow(rawRows);
  if (!detected) return { ok: false, errors: [NO_HEADER_ERROR], warnings };

  const { headerIndex, mapping } = detected;
  const missing = KEYWORDS_REQUIRED.filter((c) => mapping[c] === undefined);
  if (missing.length > 0) {
    return { ok: false, errors: [`Missing required columns: ${missing.join(", ")}. Detected headers (row ${headerIndex + 1}): ${rawRows[headerIndex].join(", ")}`], warnings };
  }

  const hasDate = mapping.date !== undefined;
  const dateRange = !hasDate ? extractReportDateRange(rawRows, headerIndex) : null;
  if (!hasDate && !dateRange) {
    return { ok: false, errors: ["No Date column found and no date range detected in the report header."], warnings };
  }
  if (!hasDate && dateRange) {
    warnings.push(`No Date column — using report end date ${dateRange.endDate} for all rows (aggregate report).`);
  }

  const hasQualityScore = mapping.quality_score !== undefined;
  const errors: string[] = [];
  const rows: ParsedKeywordRow[] = [];

  for (let i = headerIndex + 1; i < rawRows.length; i++) {
    const raw = rawRows[i];
    const rowNum = i + 1;
    if (raw.every((c) => c.trim() === "")) continue;
    if (isTotalRow(raw)) continue;

    let date: string;
    if (hasDate) {
      const dr = parseDate(cellAt(raw, mapping.date), rowNum);
      if (!dr.ok) { errors.push(dr.error); continue; }
      date = dr.value;
    } else {
      date = dateRange!.endDate;
    }

    const keyword = cellAt(raw, mapping.keyword).trim();
    if (!keyword) continue;
    if (isGoogleAdsTotalRowName(keyword)) continue;

    const matchType = cellAt(raw, mapping.match_type).trim() || "—";
    const campaignName = cellAt(raw, mapping.campaign).trim() || "(unnamed)";
    if (isGoogleAdsTotalRowName(campaignName)) continue;
    const adGroupName = cellAt(raw, mapping.ad_group).trim() || "(unnamed)";
    const campaignId = mapping.campaign_id !== undefined
      ? cellAt(raw, mapping.campaign_id).trim() || fallbackId(campaignName)
      : fallbackId(campaignName);
    const adGroupId = mapping.ad_group_id !== undefined
      ? cellAt(raw, mapping.ad_group_id).trim() || fallbackId(adGroupName, campaignName)
      : fallbackId(adGroupName, campaignName);

    const row: ParsedKeywordRow = {
      date, keyword, campaignId, campaignName, adGroupId, adGroupName, matchType,
      clicks: parseInteger(cellAt(raw, mapping.clicks)),
      impressions: parseInteger(cellAt(raw, mapping.impressions)),
      cost: parseMoney(cellAt(raw, mapping.cost)),
      conversions: parseFloatMetric(cellAt(raw, mapping.conversions)),
    };

    if (hasQualityScore) {
      const qs = parseFloatMetric(cellAt(raw, mapping.quality_score));
      if (qs > 0) row.qualityScore = qs;
    }

    rows.push(row);
  }

  if (errors.length > 0) return { ok: false, errors, warnings };
  if (rows.length === 0) return { ok: false, errors: ["No valid data rows found after header."], warnings };
  warnings.push(`Parsed ${rows.length} keyword rows.`);
  return { ok: true, rows, warnings };
}
