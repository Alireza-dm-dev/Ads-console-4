"use client";

import { useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { cn } from "@/lib/utils";
import type { SourceMediumData } from "../actions";
import type { TrendState } from "../mock-data";

function fmt(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

const trendColor: Record<TrendState, string> = {
  positive: "text-emerald-400",
  negative: "text-red-400",
  neutral: "text-muted-foreground/60",
};

function fmtDuration(seconds: number): string {
  if (seconds <= 0) return "0s";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  if (m === 0) return `${s}s`;
  return `${m}m ${s}s`;
}

const CHART_COLORS = [
  "var(--tint-ga4, #8b5cf6)",
  "#22c55e",
  "#f59e0b",
  "#3b82f6",
  "#ef4444",
  "#ec4899",
  "#06b6d4",
  "#84cc16",
  "#a855f7",
  "#f97316",
];

export function SourceMediumWidget({ data }: { data: SourceMediumData }) {
  const [chartFilter, setChartFilter] = useState<string>("_all");

  const chartData = useMemo(() => {
    if (chartFilter === "_all") {
      const byDate = new Map<string, number>();
      for (const p of data.chartPoints) {
        byDate.set(p.date, (byDate.get(p.date) ?? 0) + p.activeUsers);
      }
      return Array.from(byDate, ([date, activeUsers]) => ({ date, activeUsers }))
        .sort((a, b) => a.date.localeCompare(b.date));
    }
    return data.chartPoints
      .filter((p) => p.sourceMedium === chartFilter)
      .map((p) => ({ date: p.date, activeUsers: p.activeUsers }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [data.chartPoints, chartFilter]);

  const hasData = data.tableRows.length > 0;

  return (
    <div className="flex flex-col gap-5 rounded-3xl border border-[var(--glass-border)] bg-[var(--glass-surface)] p-5 shadow-[0_24px_60px_-24px_var(--glass-shadow)] backdrop-blur-xl sm:p-6">
      {/* Section header */}
      <div className="flex items-center gap-3">
        <div className="flex size-9 items-center justify-center rounded-xl border border-[var(--tint-ga4,theme(colors.violet.500))]/30 bg-[var(--tint-ga4,theme(colors.violet.500))]/15 text-[var(--tint-ga4,theme(colors.violet.500))]">
          <BarChart3 className="size-[18px]" />
        </div>
        <div>
          <h2 className="text-[17px] font-[680] tracking-tight text-foreground">Source / Medium</h2>
          <p className="text-[12.5px] text-muted-foreground">Traffic acquisition breakdown from GA4.</p>
        </div>
      </div>

      {!hasData && (
        <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
          <p className="text-[14px] font-[600] text-foreground">No source / medium data yet</p>
          <p className="max-w-sm text-[12.5px] text-muted-foreground">
            Connect GA4 and run a sync on the <a href="/connect-google" className="text-[var(--tint-ga4,theme(colors.violet.500))] hover:underline">Connect Google</a> page to see traffic acquisition data.
          </p>
        </div>
      )}

      {hasData && (
        <>
          {/* Table */}
          <div className="overflow-x-auto rounded-[14px] border border-[var(--glass-border)]">
            <table className="w-full min-w-[600px]">
              <thead>
                <tr className="border-b border-[var(--glass-border)] bg-[var(--glass-surface)]">
                  <th className="whitespace-nowrap px-3 py-2 text-left font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground/50">Source / medium</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground/50">Active users</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground/50">Sessions</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground/50">Avg. duration</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground/50">Key events</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--glass-border)]">
                {data.tableRows.map((row, i) => (
                  <tr key={i} className="transition-colors hover:bg-[var(--glass-surface)]">
                    <td className="whitespace-nowrap px-3 py-2.5 text-[12.5px] font-medium text-foreground">
                      <span className="mr-2 inline-block size-2 rounded-full" style={{ backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }} />
                      {row.sourceMedium}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[12.5px]">
                      {fmt(row.activeUsers)}
                      <span className={cn("ml-1.5 text-[10px]", trendColor[row.activeUsersTrend])}>{row.activeUsersChange}</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[12.5px]">
                      {fmt(row.sessions)}
                      <span className={cn("ml-1.5 text-[10px]", trendColor[row.sessionsTrend])}>{row.sessionsChange}</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[12.5px]">{row.averageSessionDuration > 0 ? fmtDuration(row.averageSessionDuration) : "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[12.5px]">
                      {fmt(row.keyEvents)}
                      <span className={cn("ml-1.5 text-[10px]", trendColor[row.keyEventsTrend])}>{row.keyEventsChange}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Chart */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h3 className="text-[14px] font-[650] tracking-tight text-foreground">Active users over time</h3>
              <select
                value={chartFilter}
                onChange={(e) => setChartFilter(e.target.value)}
                className="h-7 rounded-lg border border-[var(--glass-border)] bg-transparent px-2 font-mono text-[11px] text-foreground transition-colors focus:border-[var(--glass-highlight)] focus:outline-none cursor-pointer"
              >
                <option value="_all">All sources</option>
                {data.sourceMediumOptions.map((sm) => (
                  <option key={sm} value={sm}>{sm}</option>
                ))}
              </select>
            </div>

            {chartData.length > 0 ? (
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--glass-border)" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                      tickLine={false}
                      axisLine={{ stroke: "var(--glass-border)" }}
                      tickFormatter={(v: string) => {
                        const parts = v.split("-");
                        return `${parts[1]}/${parts[2]}`;
                      }}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                      tickLine={false}
                      axisLine={false}
                      width={40}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--glass-surface)",
                        border: "1px solid var(--glass-border)",
                        borderRadius: "10px",
                        fontSize: "12px",
                        color: "var(--foreground)",
                      }}
                      labelFormatter={(label) => {
                        const s = String(label);
                        const d = new Date(`${s}T00:00:00Z`);
                        return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="activeUsers"
                      name="Active users"
                      stroke={chartFilter === "_all" ? "var(--tint-ga4, #8b5cf6)" : CHART_COLORS[data.sourceMediumOptions.indexOf(chartFilter) % CHART_COLORS.length]}
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 4, strokeWidth: 0 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="flex items-center justify-center h-[120px] text-[12.5px] text-muted-foreground/50">
                No chart data for the selected source.
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
