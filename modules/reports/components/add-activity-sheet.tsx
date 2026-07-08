"use client";

import { useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { ActivityType, ManualActivityFormInput, ReportListItem } from "@/modules/reports/types";

const ACTIVITY_TYPE_OPTIONS: { value: ActivityType; label: string }[] = [
  { value: "seo", label: "SEO" },
  { value: "google_ads", label: "Google Ads" },
  { value: "content", label: "Content" },
  { value: "technical", label: "Technical" },
  { value: "cro", label: "CRO" },
  { value: "analytics", label: "Analytics" },
  { value: "other", label: "Other" },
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
    type: "seo" as ActivityType,
    date: todayIsoDate(),
    title: "",
    description: "",
    owner: "",
    relatedReportId: "",
  };
}

interface AddActivitySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reports: ReportListItem[];
  onAdd: (input: ManualActivityFormInput) => void;
}

/**
 * Sheet form for logging a manual project activity. Adds to local state only
 * via `onAdd` — entries are session-only until database persistence is added.
 */
export function AddActivitySheet({ open, onOpenChange, reports, onAdd }: AddActivitySheetProps) {
  const [form, setForm] = useState(blankFormState);
  const [error, setError] = useState<string | null>(null);

  function resetForm() {
    setForm(blankFormState());
    setError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const title = form.title.trim();
    const description = form.description.trim();

    if (!form.type || !form.date || !title || !description) {
      setError("Type, date, title, and description are required.");
      return;
    }

    onAdd({
      type: form.type,
      date: form.date,
      title,
      description,
      owner: form.owner.trim() || undefined,
      relatedReportId: form.relatedReportId || undefined,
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
          <SheetTitle>Add manual activity</SheetTitle>
          <SheetDescription>
            Log SEO, ads, content, or other project work for this period. Added activities are
            session-only and will reset on refresh until database persistence is added.
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
          <Field label="Activity type" htmlFor="activity-type">
            <select
              id="activity-type"
              value={form.type}
              onChange={(event) => setForm((prev) => ({ ...prev, type: event.target.value as ActivityType }))}
              className={selectClassName}
            >
              {ACTIVITY_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Date" htmlFor="activity-date">
            <Input
              id="activity-date"
              type="date"
              value={form.date}
              onChange={(event) => setForm((prev) => ({ ...prev, date: event.target.value }))}
              required
            />
          </Field>

          <Field label="Title" htmlFor="activity-title">
            <Input
              id="activity-title"
              value={form.title}
              onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
              placeholder="e.g. Updated meta descriptions for top landing pages"
              required
            />
          </Field>

          <Field label="Description" htmlFor="activity-description">
            <textarea
              id="activity-description"
              value={form.description}
              onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
              placeholder="What was done and why it matters"
              className={textareaClassName}
              required
            />
          </Field>

          <Field label="Owner (optional)" htmlFor="activity-owner">
            <Input
              id="activity-owner"
              value={form.owner}
              onChange={(event) => setForm((prev) => ({ ...prev, owner: event.target.value }))}
              placeholder="e.g. Alex"
            />
          </Field>

          <Field label="Related report (optional)" htmlFor="activity-related-report">
            <select
              id="activity-related-report"
              value={form.relatedReportId}
              onChange={(event) => setForm((prev) => ({ ...prev, relatedReportId: event.target.value }))}
              className={selectClassName}
            >
              <option value="">None</option>
              {reports.map((report) => (
                <option key={report.id} value={report.id}>
                  {report.cadence} · {report.periodStart} – {report.periodEnd}
                </option>
              ))}
            </select>
          </Field>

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
            <Button type="submit">Add activity</Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
