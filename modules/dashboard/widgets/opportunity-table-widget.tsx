import { Sparkles } from "lucide-react";

import { cn } from "@/lib/utils";
import type { DataTableData } from "../mock-data";
import { EmptyState } from "./empty-state";

/**
 * Renders one "Search Console opportunity" table from `DataTableData`. The
 * emerald "growth" accent distinguishes opportunity tables (things to
 * capture) from `HealthTableWidget` (things going wrong) — same generic
 * column/row shape, different framing for the marketer reading it.
 */
export function OpportunityTableWidget({
  title,
  description,
  data,
}: {
  title: string;
  description: string;
  data: DataTableData;
}) {
  return (
    <article className="flex h-full flex-col gap-4 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface-strong)] p-4 shadow-[0_16px_40px_-20px_var(--glass-shadow)] backdrop-blur-xl ring-1 ring-inset ring-[var(--glass-highlight)]/40 sm:p-5">
      <header className="flex items-start gap-3">
        <span
          aria-hidden
          className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border border-[var(--tint-search-console)]/30 bg-[var(--tint-search-console)]/10 text-[var(--tint-search-console)]"
        >
          <Sparkles className="size-4" />
        </span>
        <div>
          <h3 className="text-base font-semibold text-foreground">{title}</h3>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      </header>

      {data.rows.length === 0 ? (
        <EmptyState message={data.emptyMessage} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--glass-border)]">
          <table className="w-full min-w-[46rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-[var(--glass-border)] bg-[var(--glass-surface)] text-left text-xs tracking-wide text-muted-foreground uppercase">
                {data.columns.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    className={cn("px-3 py-2.5 font-medium whitespace-nowrap", column.align === "right" && "text-right")}
                  >
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-b border-[var(--glass-border)] odd:bg-white/[0.02] last:border-0">
                  {data.columns.map((column) => (
                    <td
                      key={column.key}
                      className={cn(
                        "px-3 py-2.5 text-foreground/85",
                        column.align === "right" ? "text-right tabular-nums" : "min-w-[14rem]",
                      )}
                    >
                      {row[column.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}
