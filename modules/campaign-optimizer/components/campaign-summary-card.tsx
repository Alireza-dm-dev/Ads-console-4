"use client";

import { AlertTriangle, ArrowUpRight, Ban, FileText, MinusCircle, PlusCircle, RefreshCw, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CampaignSummary } from "../types";

function fmt(n: number): string {
  return n.toLocaleString("en-US");
}

function fmtCurrency(n: number): string {
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtPct(n: number): string {
  return `${(n * 100).toFixed(2)}%`;
}

interface StatProps {
  label: string;
  value: string;
  tint?: boolean;
  warn?: boolean;
}

function Stat({ label, value, tint, warn }: StatProps) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/50">
        {label}
      </span>
      <span
        className={
          warn
            ? "font-mono text-[15px] font-bold text-destructive"
            : tint
              ? "font-mono text-[15px] font-bold text-amber-400"
              : "font-mono text-[15px] font-bold text-foreground"
        }
      >
        {value}
      </span>
    </div>
  );
}

interface RecCountProps {
  icon: React.ReactNode;
  label: string;
  count: number;
  color: string;
}

function RecCount({ icon, label, count, color }: RecCountProps) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex size-7 items-center justify-center rounded-lg" style={{ background: `${color}20`, color }}>
        {icon}
      </span>
      <div className="flex flex-col">
        <span className="font-mono text-[13px] font-bold text-foreground">{count}</span>
        <span className="text-[11px] text-muted-foreground/60">{label}</span>
      </div>
    </div>
  );
}

export function CampaignSummaryCard({
  summary,
  onEditContext,
  contextEditorOpen,
}: {
  summary: CampaignSummary;
  onEditContext?: () => void;
  contextEditorOpen?: boolean;
}) {
  const t = summary.totals;

  return (
    <div className="flex flex-col gap-4 rounded-[18px] border border-[var(--glass-border)] bg-[var(--glass-surface)] p-5 shadow-[0_20px_50px_-24px_var(--glass-shadow)] backdrop-blur-[16px]">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="text-[16px] font-[680] tracking-tight text-foreground truncate max-w-[50%]">
          {summary.campaignName}
        </h3>
        <div className="flex items-center gap-2 flex-wrap">
          {summary.context && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/20 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold text-amber-400/70">
              <FileText className="size-2.5" />
              Context added
            </span>
          )}
          {onEditContext && (
            <button
              onClick={onEditContext}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-all cursor-pointer",
                contextEditorOpen
                  ? "border border-amber-400/30 bg-amber-400/20 text-amber-400"
                  : "border border-[var(--glass-border)] bg-transparent text-muted-foreground/50 hover:bg-[var(--glass-surface-strong)] hover:text-foreground",
              )}
            >
              <FileText className="size-3" />
              {summary.context ? "Edit context" : "Add context"}
            </button>
          )}
          {summary.wastedSpend > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-destructive/25 bg-destructive/10 px-2.5 py-0.5 text-[11px] font-semibold text-destructive">
              <AlertTriangle className="size-3" />
              {fmtCurrency(summary.wastedSpend)} wasted
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-x-4 gap-y-3 sm:grid-cols-4 lg:grid-cols-7">
        <Stat label="Clicks" value={fmt(t.clicks)} />
        <Stat label="Impressions" value={fmt(t.impressions)} />
        <Stat label="Cost" value={fmtCurrency(t.cost)} />
        <Stat label="Conversions" value={fmt(t.conversions)} />
        <Stat label="CTR" value={fmtPct(t.ctr)} />
        <Stat label="CPC" value={fmtCurrency(t.cpc)} />
        <Stat label="CPA" value={t.cpa !== null ? fmtCurrency(t.cpa) : "—"} />
      </div>

      <div className="grid grid-cols-2 gap-3 border-t border-[var(--glass-border)] pt-3 sm:grid-cols-5">
        <RecCount
          icon={<Ban className="size-3.5" />}
          label="Negative keywords"
          count={summary.negativeKeywordCount}
          color="#ef4444"
        />
        <RecCount
          icon={<Search className="size-3.5" />}
          label="Review terms"
          count={summary.reviewSearchTermCount}
          color="#f97316"
        />
        <RecCount
          icon={<PlusCircle className="size-3.5" />}
          label="Add as keyword"
          count={summary.addAsKeywordCount}
          color="#22c55e"
        />
        <RecCount
          icon={<MinusCircle className="size-3.5" />}
          label="Pause / remove"
          count={summary.pauseRemoveCount}
          color="#f59e0b"
        />
        <RecCount
          icon={<RefreshCw className="size-3.5" />}
          label="Match type change"
          count={summary.changeMatchTypeCount}
          color="#3b82f6"
        />
      </div>

      {(summary.topOpportunity || summary.topRisk) && (
        <div className="grid gap-2 border-t border-[var(--glass-border)] pt-3 lg:grid-cols-2">
          {summary.topOpportunity && !summary.topOpportunity.startsWith("No ") && (
            <div className="flex items-start gap-2 rounded-xl bg-emerald-500/5 border border-emerald-500/15 px-3 py-2">
              <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 text-emerald-400" />
              <span className="text-[12px] leading-relaxed text-emerald-400/90 line-clamp-2">{summary.topOpportunity}</span>
            </div>
          )}
          {summary.topRisk && !summary.topRisk.startsWith("No ") && (
            <div className="flex items-start gap-2 rounded-xl bg-destructive/5 border border-destructive/15 px-3 py-2">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
              <span className="text-[12px] leading-relaxed text-destructive/90 line-clamp-2">{summary.topRisk}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function AggregateSummaryCard({ summaries }: { summaries: CampaignSummary[] }) {
  if (summaries.length === 0) return null;

  const totals = summaries.reduce(
    (acc, s) => ({
      clicks: acc.clicks + s.totals.clicks,
      impressions: acc.impressions + s.totals.impressions,
      cost: acc.cost + s.totals.cost,
      conversions: acc.conversions + s.totals.conversions,
    }),
    { clicks: 0, impressions: 0, cost: 0, conversions: 0 },
  );

  const ctr = totals.impressions > 0 ? totals.clicks / totals.impressions : 0;
  const cpc = totals.clicks > 0 ? totals.cost / totals.clicks : 0;
  const cpa = totals.conversions > 0 ? totals.cost / totals.conversions : null;
  const wastedSpend = summaries.reduce((s, c) => s + c.wastedSpend, 0);
  const negCount = summaries.reduce((s, c) => s + c.negativeKeywordCount, 0);
  const reviewCount = summaries.reduce((s, c) => s + c.reviewSearchTermCount, 0);
  const addCount = summaries.reduce((s, c) => s + c.addAsKeywordCount, 0);
  const pauseCount = summaries.reduce((s, c) => s + c.pauseRemoveCount, 0);
  const matchCount = summaries.reduce((s, c) => s + c.changeMatchTypeCount, 0);

  const aggSummary: CampaignSummary = {
    campaignId: "_all",
    campaignName: `All campaigns (${summaries.length})`,
    totals: {
      campaignId: "_all",
      campaignName: `All campaigns (${summaries.length})`,
      clicks: totals.clicks,
      impressions: totals.impressions,
      cost: totals.cost,
      conversions: totals.conversions,
      ctr, cpc, cpa,
    },
    wastedSpend: Math.round(wastedSpend * 100) / 100,
    negativeKeywordCount: negCount,
    reviewSearchTermCount: reviewCount,
    addAsKeywordCount: addCount,
    pauseRemoveCount: pauseCount,
    changeMatchTypeCount: matchCount,
    topOpportunity: summaries.find((s) => !s.topOpportunity.startsWith("No "))?.topOpportunity ?? "No keyword addition opportunities found.",
    topRisk: summaries.find((s) => !s.topRisk.startsWith("No "))?.topRisk ?? "No negative keyword candidates found.",
  };

  return <CampaignSummaryCard summary={aggSummary} />;
}
