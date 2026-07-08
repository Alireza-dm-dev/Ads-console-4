import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ExportColumn {
  key: string;
  label: string;
}

export type ExportRow = Record<string, string | number | null | undefined>;

export interface ExportOptions {
  columns: ExportColumn[];
  rows: ExportRow[];
  filename: string;
  maxRows?: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9_\-. ]/g, "").trim() || "export";
}

function cellValue(value: string | number | null | undefined): string {
  if (value == null) return "";
  return String(value);
}

function prepareRows(options: ExportOptions): string[][] {
  const { columns, rows, maxRows } = options;
  const sliced = maxRows != null && maxRows > 0 ? rows.slice(0, maxRows) : rows;
  return sliced.map((row) => columns.map((col) => cellValue(row[col.key])));
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

function escapeCsvField(field: string): string {
  if (field.includes(",") || field.includes('"') || field.includes("\n")) {
    return `"${field.replace(/"/g, '""')}"`;
  }
  return field;
}

export function exportTableToCsv(options: ExportOptions): void {
  const headers = options.columns.map((col) => escapeCsvField(col.label));
  const bodyRows = prepareRows(options).map((row) =>
    row.map(escapeCsvField).join(","),
  );

  const csv = [headers.join(","), ...bodyRows].join("\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  triggerDownload(blob, `${sanitizeFilename(options.filename)}.csv`);
}

// ---------------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------------

export function exportTableToExcel(options: ExportOptions): void {
  const headers = options.columns.map((col) => col.label);
  const bodyRows = prepareRows(options);

  const ws = XLSX.utils.aoa_to_sheet([headers, ...bodyRows]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Export");

  const buffer = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  triggerDownload(blob, `${sanitizeFilename(options.filename)}.xlsx`);
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

export function exportTableToPdf(options: ExportOptions): void {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });

  const headers = options.columns.map((col) => col.label);
  const bodyRows = prepareRows(options);

  autoTable(doc, {
    head: [headers],
    body: bodyRows,
    startY: 40,
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [41, 41, 61] },
    margin: { top: 40, left: 20, right: 20 },
  });

  doc.save(`${sanitizeFilename(options.filename)}.pdf`);
}
