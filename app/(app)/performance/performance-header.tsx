"use client";

import { useRouter } from "next/navigation";
import type { DateRangeOption } from "@/modules/dashboard/types";
import { DateRangeSelector } from "@/modules/dashboard/layouts/date-range-selector";

const RANGE_DISPLAY_LABELS: Record<string, string> = {
  last_7_days: "Last 7 complete days",
  last_30_days: "Last 30 complete days",
  last_90_days: "Last 90 complete days",
};

export function PerformanceHeader({ selectedRange = "last_7_days" }: { selectedRange?: DateRangeOption }) {
  const router = useRouter();

  function handleRangeChange(value: DateRangeOption) {
    if (value === "custom") return;
    router.push(`/performance?range=${value}`);
  }

  return (
    <header className="relative z-10 flex flex-col gap-4 rounded-3xl border border-[var(--glass-border)] bg-[var(--glass-surface)] p-5 shadow-[0_24px_60px_-24px_var(--glass-shadow)] backdrop-blur-xl sm:p-6 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">Performance</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Explore traffic, campaign, landing page, and channel performance in more detail.
        </p>
        <p aria-live="polite" className="text-xs text-muted-foreground/80">
          {RANGE_DISPLAY_LABELS[selectedRange] ?? RANGE_DISPLAY_LABELS.last_7_days}
        </p>
      </div>

      <DateRangeSelector
        value={selectedRange}
        onChange={handleRangeChange}
        comparison={{ preset: "none" }}
        onApply={() => {}}
      />
    </header>
  );
}
