/**
 * Search Console CSV parser.
 *
 * Handles exports from search.google.com/search-console → Performance → Export.
 * Google exports two main report shapes:
 *
 *   1. Queries report: Top queries | Clicks | Impressions | CTR | Position
 *   2. Queries + Date:  Date | Top queries | Clicks | Impressions | CTR | Position
 *   3. Pages report:    Top pages  | Clicks | Impressions | CTR | Position
 *   4. Pages + Date:    Date | Top pages  | Clicks | Impressions | CTR | Position
 *
 * Column names are matched case-insensitively. CTR is parsed from percentage
 * strings (e.g. "3.45%") or decimals. Title/date-range preamble rows are
 * auto-skipped (same logic as the Google Ads parser).
 *
 * Also supports XLSX/XLS via the shared spreadsheetToCsvText helper.
 */
import * as XLSX from "xlsx";

export function spreadsheetToCsvText(buffer: ArrayBuffer): string {
  const workbook = XLSX.read(buffer, { type: "array" });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) throw new Error("Spreadsheet has no sheets.");
  const sheet = workbook.Sheets[firstSheetName];
  if (!sheet) throw new Error("Could not read the first worksheet.");
  return XLSX.utils.sheet_to_csv(sheet);
}

export interface ParsedScQueryRow {
  date: string;
  query: string;
  clicks: number;
  impressions: number;
  ctr: number | null;
  position: number | null;
}

export interface ParsedScPageRow {
  date: string;
  page: string;
  clicks: number;
  impressions: number;
  ctr: number | null;
  position: number | null;
}

export type ScCsvParseResult<T> =
  | { ok: true; rows: T[] }
  | { ok: false; errors: string[] };

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

function splitCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const QUERY_ALIASES = new Set(["topqueries", "query", "queries", "searchquery", "keyword"]);
const PAGE_ALIASES = new Set(["toppages", "page", "pages", "url", "landingpage"]);
const DATE_ALIASES = new Set(["date", "day"]);
const CLICKS_ALIASES = new Set(["clicks", "click"]);
const IMPRESSIONS_ALIASES = new Set(["impressions", "impr", "impression"]);
const CTR_ALIASES = new Set(["ctr", "clickthroughrate"]);
const POSITION_ALIASES = new Set(["position", "avgposition", "averageposition"]);

function findColumn(headers: string[], aliases: Set<string>): number {
  return headers.findIndex((h) => aliases.has(normalizeHeader(h)));
}

function parseNumber(val: string): number {
  const cleaned = val.replace(/,/g, "").replace(/[^0-9.\-]/g, "");
  const n = parseFloat(cleaned);
  return isNaN(n) ? 0 : n;
}

function parseCtr(val: string): number | null {
  if (!val || val === "--") return null;
  const cleaned = val.replace(/%/g, "").replace(/,/g, "").trim();
  const n = parseFloat(cleaned);
  if (isNaN(n)) return null;
  return n > 1 ? n / 100 : n;
}

function parsePosition(val: string): number | null {
  if (!val || val === "--") return null;
  const n = parseFloat(val.replace(/,/g, ""));
  return isNaN(n) ? null : n;
}

function isHeaderRow(fields: string[]): boolean {
  const norm = fields.map(normalizeHeader);
  const hasMetric = norm.some((h) => CLICKS_ALIASES.has(h) || IMPRESSIONS_ALIASES.has(h));
  const hasDim = norm.some((h) => QUERY_ALIASES.has(h) || PAGE_ALIASES.has(h) || DATE_ALIASES.has(h));
  return hasMetric && hasDim;
}

function inferDateFromPreamble(lines: string[]): string | null {
  for (const line of lines.slice(0, 5)) {
    const match = line.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (match) return match[0];
    const longMatch = line.match(/(\w+ \d{1,2}, \d{4})/);
    if (longMatch) {
      const d = new Date(longMatch[1]);
      if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Public parsers
// ---------------------------------------------------------------------------

export function parseSearchConsoleQueriesCsv(csvText: string, fallbackDate?: string): ScCsvParseResult<ParsedScQueryRow> {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { ok: false, errors: ["File is empty or has no data rows."] };

  const preambleDate = inferDateFromPreamble(lines);

  const headerIdx = lines.findIndex((l) => isHeaderRow(splitCsvLine(l)));
  if (headerIdx < 0) return { ok: false, errors: ["Could not find a header row with query/clicks columns."] };

  const headers = splitCsvLine(lines[headerIdx]);
  const qCol = findColumn(headers, QUERY_ALIASES);
  const dateCol = findColumn(headers, DATE_ALIASES);
  const clicksCol = findColumn(headers, CLICKS_ALIASES);
  const imprCol = findColumn(headers, IMPRESSIONS_ALIASES);
  const ctrCol = findColumn(headers, CTR_ALIASES);
  const posCol = findColumn(headers, POSITION_ALIASES);

  if (qCol < 0) return { ok: false, errors: ["No query/keyword column found."] };
  if (clicksCol < 0 && imprCol < 0) return { ok: false, errors: ["No clicks or impressions column found."] };

  const defaultDate = fallbackDate ?? preambleDate ?? new Date().toISOString().slice(0, 10);
  const rows: ParsedScQueryRow[] = [];

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const fields = splitCsvLine(lines[i]);
    const query = fields[qCol]?.trim();
    if (!query) continue;

    const date = dateCol >= 0 && fields[dateCol] ? fields[dateCol].trim() : defaultDate;

    rows.push({
      date,
      query,
      clicks: clicksCol >= 0 ? parseNumber(fields[clicksCol] ?? "0") : 0,
      impressions: imprCol >= 0 ? parseNumber(fields[imprCol] ?? "0") : 0,
      ctr: ctrCol >= 0 ? parseCtr(fields[ctrCol] ?? "") : null,
      position: posCol >= 0 ? parsePosition(fields[posCol] ?? "") : null,
    });
  }

  if (rows.length === 0) return { ok: false, errors: ["No data rows found after header."] };
  return { ok: true, rows };
}

export function parseSearchConsolePagesCsv(csvText: string, fallbackDate?: string): ScCsvParseResult<ParsedScPageRow> {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { ok: false, errors: ["File is empty or has no data rows."] };

  const preambleDate = inferDateFromPreamble(lines);

  const headerIdx = lines.findIndex((l) => isHeaderRow(splitCsvLine(l)));
  if (headerIdx < 0) return { ok: false, errors: ["Could not find a header row with page/clicks columns."] };

  const headers = splitCsvLine(lines[headerIdx]);
  const pageCol = findColumn(headers, PAGE_ALIASES);
  const dateCol = findColumn(headers, DATE_ALIASES);
  const clicksCol = findColumn(headers, CLICKS_ALIASES);
  const imprCol = findColumn(headers, IMPRESSIONS_ALIASES);
  const ctrCol = findColumn(headers, CTR_ALIASES);
  const posCol = findColumn(headers, POSITION_ALIASES);

  if (pageCol < 0) return { ok: false, errors: ["No page/URL column found."] };
  if (clicksCol < 0 && imprCol < 0) return { ok: false, errors: ["No clicks or impressions column found."] };

  const defaultDate = fallbackDate ?? preambleDate ?? new Date().toISOString().slice(0, 10);
  const rows: ParsedScPageRow[] = [];

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const fields = splitCsvLine(lines[i]);
    const page = fields[pageCol]?.trim();
    if (!page) continue;

    const date = dateCol >= 0 && fields[dateCol] ? fields[dateCol].trim() : defaultDate;

    rows.push({
      date,
      page,
      clicks: clicksCol >= 0 ? parseNumber(fields[clicksCol] ?? "0") : 0,
      impressions: imprCol >= 0 ? parseNumber(fields[imprCol] ?? "0") : 0,
      ctr: ctrCol >= 0 ? parseCtr(fields[ctrCol] ?? "") : null,
      position: posCol >= 0 ? parsePosition(fields[posCol] ?? "") : null,
    });
  }

  if (rows.length === 0) return { ok: false, errors: ["No data rows found after header."] };
  return { ok: true, rows };
}
