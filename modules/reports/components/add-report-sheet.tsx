"use client";

import { useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { ReportCadence, ReportFormInput, ReportMetricSummary, ReportStatusUi } from "@/modules/reports/types";

const CADENCE_OPTIONS: { value: ReportCadence; label: string }[] = [
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "client", label: "Client" },
];

const STATUS_OPTIONS: { value: ReportStatusUi; label: string }[] = [
  { value: "draft", label: "Draft" },
  { value: "ready", label: "Ready" },
  { value: "failed", label: "Needs attention" },
];

type TrendOption = NonNullable<ReportMetricSummary["trend"]> | "";

const TREND_OPTIONS: { value: TrendOption; label: string }[] = [
  { value: "", label: "None" },
  { value: "up", label: "Up" },
  { value: "down", label: "Down" },
  { value: "flat", label: "Flat" },
];

const selectClassName =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm text-foreground outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

const textareaClassName =
  "min-h-16 w-full resize-y rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm text-foreground outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function blankFormState() {
  return {
    cadence: "weekly" as ReportCadence,
    status: "draft" as ReportStatusUi,
    periodStart: todayIsoDate(),
    periodEnd: todayIsoDate(),
    headline: "",
    summary: "",
    metricLabel: "",
    metricValue: "",
    metricDelta: "",
    metricTrend: "" as TrendOption,
  };
}

interface AddReportSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (input: ReportFormInput) => void;
}

/**
 * Sheet form for creating a mock report. Adds to local state only via
 * `onAdd` — entries are session-only until report generation and database
 * persistence are connected.
 */
export function AddReportSheet({ open, onOpenChange, onAdd }: AddReportSheetProps) {
  const [form, setForm] = useState(blankFormState);
  const [error, setError] = useState<string | null>(null);

  function resetForm() {
    setForm(blankFormState());
    setError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const headline = form.headline.trim();
    const summary = form.summary.trim();

    if (!form.cadence || !form.status || !form.periodStart || !form.periodEnd || !headline || !summary) {
      setError("Report type, status, period start/end, headline, and summary are required.");
      return;
    }

    if (form.periodStart > form.periodEnd) {
      setError("Period start must be on or before period end.");
      return;
    }

    const metricLabel = form.metricLabel.trim();
    const metricValue = form.metricValue.trim();
    const keyMetrics: ReportMetricSummary[] = [];
    if (metricLabel && metricValue) {
      keyMetrics.push({
        label: metricLabel,
        value: metricValue,
        delta: form.metricDelta.trim() || undefined,
        trend: form.metricTrend || undefined,
      });
    }

    onAdd({
      cadence: form.cadence,
      status: form.status,
      periodStart: form.periodStart,
      periodEnd: form.periodEnd,
      headline,
      summary,
      keyMetrics,
    });

    resetForm();
    onOpenChange(false);
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) resetForm();
        onOpenChange(nextOpen);
      }}
    >
      <SheetContent className="flex flex-col">
        <SheetHeader>
          <SheetTitle>Add report</SheetTitle>
          <SheetDescription>
            Create a mock report for this session. Added reports are session-only and will reset on
            refresh until report generation and database persistence are connected.
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
          <Field label="Report type" htmlFor="report-cadence">
            <select
              id="report-cadence"
              value={form.cadence}
              onChange={(event) => setForm((prev) => ({ ...prev, cadence: event.target.value as ReportCadence }))}
              className={selectClassName}
            >
              {CADENCE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Status" htmlFor="report-status">
            <select
              id="report-status"
              value={form.status}
              onChange={(event) => setForm((prev) => ({ ...prev, status: event.target.value as ReportStatusUi }))}
              className={selectClassName}
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>

          <div className="grid grid-cols-2 gap-2">
            <Field label="Period start" htmlFor="report-period-start">
              <Input
                id="report-period-start"
                type="date"
                value={form.periodStart}
                onChange={(event) => setForm((prev) => ({ ...prev, periodStart: event.target.value }))}
                required
              />
            </Field>

            <Field label="Period end" htmlFor="report-period-end">
              <Input
                id="report-period-end"
                type="date"
                value={form.periodEnd}
                onChange={(event) => setForm((prev) => ({ ...prev, periodEnd: event.target.value }))}
                required
              />
            </Field>
          </div>

          <Field label="Headline" htmlFor="report-headline">
            <Input
              id="report-headline"
              value={form.headline}
              onChange={(event) => setForm((prev) => ({ ...prev, headline: event.target.value }))}
              placeholder="e.g. Conversions up 12% week over week"
              required
            />
          </Field>

          <Field label="Summary" htmlFor="report-summary">
            <textarea
              id="report-summary"
              value={form.summary}
              onChange={(event) => setForm((prev) => ({ ...prev, summary: event.target.value }))}
              placeholder="What happened during this period and why it matters"
              className={textareaClassName}
              required
            />
          </Field>

          <div className="flex flex-col gap-2 rounded-lg border border-border/60 bg-muted/30 p-3">
            <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Key metric (optional)
            </span>

            <div className="grid grid-cols-2 gap-2">
              <Field label="Label" htmlFor="report-metric-label">
                <Input
                  id="report-metric-label"
                  value={form.metricLabel}
                  onChange={(event) => setForm((prev) => ({ ...prev, metricLabel: event.target.value }))}
                  placeholder="e.g. Sessions"
                />
              </Field>

              <Field label="Value" htmlFor="report-metric-value">
                <Input
                  id="report-metric-value"
                  value={form.metricValue}
                  onChange={(event) => setForm((prev) => ({ ...prev, metricValue: event.target.value }))}
                  placeholder="e.g. 1,284"
                />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Field label="Delta (optional)" htmlFor="report-metric-delta">
                <Input
                  id="report-metric-delta"
                  value={form.metricDelta}
                  onChange={(event) => setForm((prev) => ({ ...prev, metricDelta: event.target.value }))}
                  placeholder="e.g. +4.2%"
                />
              </Field>

              <Field label="Trend (optional)" htmlFor="report-metric-trend">
                <select
                  id="report-metric-trend"
                  value={form.metricTrend}
                  onChange={(event) => setForm((prev) => ({ ...prev, metricTrend: event.target.value as TrendOption }))}
                  className={selectClassName}
                >
                  {TREND_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          )}

          <div className="mt-auto flex items-center justify-end gap-2 border-t border-border/60 pt-4">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Add report</Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
