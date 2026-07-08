"use client";

import { useCallback, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Target, Search, FileText } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CampaignOptimizerResult, OptimizerDateRange } from "../types";
import { CampaignSummaryCard, AggregateSummaryCard } from "./campaign-summary-card";
import { NegativeKeywordsTable, ReviewSearchTermTable, AddAsKeywordTable, KeywordChangesTable } from "./recommendation-table";
import { CampaignContextEditor } from "./campaign-context-editor";

const RANGE_OPTIONS: { value: OptimizerDateRange; label: string }[] = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
];

export function CampaignOptimizerView({
  result,
  currentRange,
  brandId,
}: {
  result: CampaignOptimizerResult;
  currentRange: OptimizerDateRange;
  brandId: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [contextEditorOpen, setContextEditorOpen] = useState(false);

  const selectedCampaign = searchParams.get("campaign") ?? "_all";

  const setRange = useCallback(
    (range: OptimizerDateRange) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("range", range);
      params.delete("campaign");
      router.push(`/campaign-optimizer?${params.toString()}`);
    },
    [router, searchParams],
  );

  const setCampaign = useCallback(
    (campaignId: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (campaignId === "_all") {
        params.delete("campaign");
      } else {
        params.set("campaign", campaignId);
      }
      setContextEditorOpen(false);
      router.push(`/campaign-optimizer?${params.toString()}`);
    },
    [router, searchParams],
  );

  const isAllCampaigns = selectedCampaign === "_all";
  const activeSummary = isAllCampaigns
    ? null
    : result.campaigns.find((c) => c.campaignId === selectedCampaign) ?? null;

  const filteredRecs = isAllCampaigns
    ? result.recommendations
    : result.recommendations.filter((r) => r.campaignId === selectedCampaign);

  const hasData = result.dataPointCount > 0;
  const hasRecs = filteredRecs.length > 0;

  const campaignLabel = isAllCampaigns ? "all-campaigns" : (activeSummary?.campaignName ?? "campaign").replace(/[^a-zA-Z0-9]/g, "-").slice(0, 40);
  const tableContext = {
    dateRange: `${result.dateRange.start}_${result.dateRange.end}`,
    campaignLabel,
  };

  return (
    <div className="dashboard-shell dark relative isolate min-h-full overflow-hidden bg-background text-foreground">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-48 -left-48 size-[34rem] rounded-full bg-[var(--atmosphere-glow-1)] blur-3xl" />
        <div className="absolute -top-40 -right-40 size-[30rem] rounded-full bg-[var(--atmosphere-glow-2)] blur-3xl" />
        <div className="absolute bottom-[-14rem] left-[-10rem] size-[28rem] rounded-full bg-[var(--atmosphere-glow-3)] blur-3xl" />
        <div className="absolute right-[-8rem] bottom-[-16rem] size-[32rem] rounded-full bg-[var(--atmosphere-glow-4)] blur-3xl" />
      </div>

      <div className="relative mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
        {/* Header */}
        <div className="flex items-start gap-4">
          <div className="flex size-[52px] shrink-0 items-center justify-center rounded-[15px] border border-amber-400/30 bg-amber-400/15 text-amber-400">
            <Target className="size-6" />
          </div>
          <div className="flex-1">
            <h1 className="text-[28px] font-[680] tracking-tight text-foreground">Campaign Optimizer</h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              Find negative keywords, new keyword opportunities, and keyword actions from your Google Ads data.
            </p>
          </div>
        </div>

        {/* Range selector */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[12px] font-semibold text-muted-foreground/50 mr-1">Range:</span>
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              onClick={() => setRange(opt.value)}
              className={cn(
                "rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition-all duration-150 cursor-pointer",
                opt.value === currentRange
                  ? "bg-amber-400/20 text-amber-400 border border-amber-400/30"
                  : "bg-[var(--glass-surface)] text-muted-foreground/60 border border-[var(--glass-border)] hover:bg-[var(--glass-surface-strong)] hover:text-foreground",
              )}
            >
              {opt.label}
            </button>
          ))}
          <span className="ml-auto text-[11px] font-mono text-muted-foreground/40">
            {result.dateRange.start} — {result.dateRange.end} · {result.dataPointCount} data points
          </span>
        </div>

        {/* No data empty state */}
        {!hasData && (
          <div className="flex flex-col items-center justify-center gap-4 rounded-[20px] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-8 py-16 text-center">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-muted-foreground/10 text-muted-foreground/30">
              <Search className="size-7" />
            </div>
            <div className="flex flex-col gap-1.5">
              <h2 className="text-[17px] font-[650] text-foreground">No campaign optimization data yet</h2>
              <p className="max-w-md text-[13px] text-muted-foreground">
                Upload Google Ads campaign, search terms, and keyword reports on the{" "}
                <a href="/connect-google" className="text-amber-400 hover:underline">Connect Google</a>{" "}
                page, or connect the Google Ads API to generate recommendations.
              </p>
            </div>
          </div>
        )}

        {hasData && result.campaigns.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-4 rounded-[20px] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-8 py-16 text-center">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-muted-foreground/10 text-muted-foreground/30">
              <Search className="size-7" />
            </div>
            <div className="flex flex-col gap-1.5">
              <h2 className="text-[17px] font-[650] text-foreground">No campaigns had impressions in this date range</h2>
              <p className="max-w-md text-[13px] text-muted-foreground">
                None of your campaigns received impressions between {result.dateRange.start} and {result.dateRange.end}. Try selecting a wider date range above.
              </p>
            </div>
          </div>
        )}

        {hasData && result.campaigns.length > 0 && (
          <>
            {/* Campaign selector */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => setCampaign("_all")}
                className={cn(
                  "rounded-[10px] px-3.5 py-2 text-[12.5px] font-semibold transition-all duration-150 cursor-pointer",
                  isAllCampaigns
                    ? "bg-foreground/15 text-foreground border border-[var(--glass-highlight)]"
                    : "bg-transparent text-muted-foreground/60 border border-[var(--glass-border)] hover:bg-[var(--glass-surface)] hover:text-foreground",
                )}
              >
                All campaigns
              </button>
              {result.campaigns.map((c) => (
                <button
                  key={c.campaignId}
                  onClick={() => setCampaign(c.campaignId)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-[12.5px] font-semibold transition-all duration-150 cursor-pointer max-w-[220px]",
                    selectedCampaign === c.campaignId
                      ? "bg-foreground/15 text-foreground border border-[var(--glass-highlight)]"
                      : "bg-transparent text-muted-foreground/60 border border-[var(--glass-border)] hover:bg-[var(--glass-surface)] hover:text-foreground",
                  )}
                >
                  <span className="truncate">{c.campaignName}</span>
                  {c.context && (
                    <FileText className="size-3 shrink-0 text-amber-400/60" />
                  )}
                </button>
              ))}
            </div>

            {/* Summary card + context editor */}
            {isAllCampaigns
              ? <AggregateSummaryCard summaries={result.campaigns} />
              : activeSummary && (
                <div className="flex flex-col gap-3">
                  <CampaignSummaryCard
                    summary={activeSummary}
                    onEditContext={() => setContextEditorOpen(!contextEditorOpen)}
                    contextEditorOpen={contextEditorOpen}
                  />
                  {contextEditorOpen && (
                    <CampaignContextEditor
                      brandId={brandId}
                      campaignId={activeSummary.campaignId}
                      campaignName={activeSummary.campaignName}
                      context={activeSummary.context}
                      onClose={() => setContextEditorOpen(false)}
                    />
                  )}
                </div>
              )
            }

            {/* Recommendation tables or empty state */}
            {!hasRecs && (
              <div className="flex flex-col items-center justify-center gap-3 rounded-[18px] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-8 py-12 text-center">
                <h3 className="text-[15px] font-[650] text-foreground">No optimization recommendations found</h3>
                <p className="max-w-md text-[13px] text-muted-foreground">
                  Try a longer date range or upload search terms and keyword data on the{" "}
                  <a href="/connect-google" className="text-amber-400 hover:underline">Connect Google</a> page.
                </p>
              </div>
            )}

            {hasRecs && (
              <div className="flex flex-col gap-6">
                <NegativeKeywordsTable recommendations={filteredRecs} context={tableContext} />
                <ReviewSearchTermTable recommendations={filteredRecs} context={tableContext} />
                <AddAsKeywordTable recommendations={filteredRecs} context={tableContext} />
                <KeywordChangesTable recommendations={filteredRecs} context={tableContext} />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
