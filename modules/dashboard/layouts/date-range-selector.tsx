"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import type {
  ComparisonPreset,
  CustomDateRange,
  DashboardComparisonRange,
  DateRangeChoice,
  DateRangeOption,
} from "../types";

const dateRangeChoices: DateRangeChoice[] = [
  { value: "yesterday", label: "Yesterday" },
  { value: "last_7_days", label: "Last 7 days" },
  { value: "last_30_days", label: "Last 30 days" },
  { value: "last_90_days", label: "Last 90 days" },
  { value: "custom", label: "Custom" },
];

const comparisonOptions: { value: ComparisonPreset; label: string }[] = [
  { value: "none", label: "None" },
  { value: "previous_period", label: "Prev. period" },
  { value: "previous_year", label: "Prev. year" },
  { value: "custom", label: "Custom" },
];

const DATE_INPUT_CLASS =
  "rounded-lg border border-input bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring/50";

export function DateRangeSelector({
  value,
  onChange,
  customRange,
  comparison,
  onApply,
}: {
  value: DateRangeOption;
  onChange: (value: DateRangeOption) => void;
  customRange?: CustomDateRange;
  comparison: DashboardComparisonRange;
  onApply: (range: CustomDateRange, comparison: DashboardComparisonRange) => void;
}) {
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [draftStart, setDraftStart] = useState(customRange?.start ?? "");
  const [draftEnd, setDraftEnd] = useState(customRange?.end ?? "");
  const [draftCompPreset, setDraftCompPreset] = useState<ComparisonPreset>(comparison.preset);
  const [draftCompStart, setDraftCompStart] = useState(comparison.customRange?.start ?? "");
  const [draftCompEnd, setDraftCompEnd] = useState(comparison.customRange?.end ?? "");
  const [error, setError] = useState<string | null>(null);

  function openPanel() {
    setDraftStart(customRange?.start ?? "");
    setDraftEnd(customRange?.end ?? "");
    setDraftCompPreset(comparison.preset);
    setDraftCompStart(comparison.customRange?.start ?? "");
    setDraftCompEnd(comparison.customRange?.end ?? "");
    setError(null);
    setIsPanelOpen(true);
  }

  function handleChoiceClick(choiceValue: DateRangeOption) {
    if (choiceValue === "custom") {
      openPanel();
    } else {
      setIsPanelOpen(false);
      onChange(choiceValue);
    }
  }

  function handleApply() {
    if (!draftStart || !draftEnd) {
      setError("Both start and end dates are required.");
      return;
    }
    if (draftStart > draftEnd) {
      setError("Start date must be on or before end date.");
      return;
    }
    if (draftCompPreset === "custom") {
      if (!draftCompStart || !draftCompEnd) {
        setError("Both comparison dates are required when using custom comparison.");
        return;
      }
      if (draftCompStart > draftCompEnd) {
        setError("Comparison start must be on or before comparison end.");
        return;
      }
    }
    const compRange: DashboardComparisonRange =
      draftCompPreset === "custom"
        ? { preset: "custom", customRange: { start: draftCompStart, end: draftCompEnd } }
        : { preset: draftCompPreset };
    onApply({ start: draftStart, end: draftEnd }, compRange);
    setIsPanelOpen(false);
    setError(null);
  }

  function handleCancel() {
    setIsPanelOpen(false);
    setError(null);
  }

  const compBtn = (active: boolean) =>
    cn(
      "rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
      active
        ? "bg-background text-foreground shadow-sm"
        : "text-muted-foreground hover:bg-background hover:text-foreground",
    );

  return (
    <div className="relative">
      <div
        role="group"
        aria-label="Dashboard date range"
        className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface)] p-1 backdrop-blur-md"
      >
        {dateRangeChoices.map((choice) => {
          const isActive = choice.value === value;
          return (
            <button
              key={choice.value}
              type="button"
              aria-pressed={isActive}
              onClick={() => handleChoiceClick(choice.value)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                isActive
                  ? "bg-[var(--glass-surface-strong)] text-foreground shadow-[0_0_0_1px_var(--glass-highlight)_inset]"
                  : "text-muted-foreground hover:bg-[var(--glass-surface-strong)] hover:text-foreground",
              )}
            >
              {choice.label}
            </button>
          );
        })}
      </div>

      {isPanelOpen && (
        <div className="absolute right-0 top-full z-20 mt-2 w-80 rounded-2xl border border-border bg-card p-4 shadow-2xl ring-1 ring-white/10">
          {/* ── Main date range ── */}
          <p className="mb-3 text-xs font-semibold text-foreground">Date range</p>
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">Start date</span>
              <input
                type="date"
                value={draftStart}
                onChange={(e) => {
                  setDraftStart(e.target.value);
                  setError(null);
                }}
                className={DATE_INPUT_CLASS}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">End date</span>
              <input
                type="date"
                value={draftEnd}
                min={draftStart || undefined}
                onChange={(e) => {
                  setDraftEnd(e.target.value);
                  setError(null);
                }}
                className={DATE_INPUT_CLASS}
              />
            </label>
          </div>

          <div className="my-4 border-t border-border" />

          {/* ── Comparison section ── */}
          <p className="mb-2 text-xs font-semibold text-foreground">Compare with</p>
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted/50 p-1">
            {comparisonOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={draftCompPreset === opt.value}
                onClick={() => {
                  setDraftCompPreset(opt.value);
                  setError(null);
                }}
                className={compBtn(draftCompPreset === opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {draftCompPreset === "custom" && (
            <div className="mt-3 flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">Comparison start</span>
                <input
                  type="date"
                  value={draftCompStart}
                  onChange={(e) => {
                    setDraftCompStart(e.target.value);
                    setError(null);
                  }}
                  className={DATE_INPUT_CLASS}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">Comparison end</span>
                <input
                  type="date"
                  value={draftCompEnd}
                  min={draftCompStart || undefined}
                  onChange={(e) => {
                    setDraftCompEnd(e.target.value);
                    setError(null);
                  }}
                  className={DATE_INPUT_CLASS}
                />
              </label>
            </div>
          )}

          {error && <p className="mt-3 text-xs text-destructive">{error}</p>}

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={handleCancel}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-[var(--glass-surface-strong)] hover:text-foreground"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
