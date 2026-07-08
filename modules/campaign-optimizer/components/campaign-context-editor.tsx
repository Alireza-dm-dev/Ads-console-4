"use client";

import { useState, useTransition } from "react";
import { Save, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { upsertCampaignContext, deleteCampaignContext } from "../context-actions";
import type { CampaignContextData } from "../types";

const inputCn =
  "w-full rounded-lg border border-[var(--glass-border)] bg-transparent px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground/30 transition-colors focus:border-amber-400/50 focus:outline-none";

const textareaCn =
  "w-full rounded-lg border border-[var(--glass-border)] bg-transparent px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground/30 transition-colors focus:border-amber-400/50 focus:outline-none resize-none";

const labelCn = "text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground/50";

interface Props {
  brandId: string;
  campaignId: string;
  campaignName: string;
  context?: CampaignContextData;
  onClose: () => void;
}

export function CampaignContextEditor({ brandId, campaignId, campaignName, context, onClose }: Props) {
  const [purpose, setPurpose] = useState(context?.purpose ?? "");
  const [targetAudience, setTargetAudience] = useState(context?.targetAudience ?? "");
  const [targetOffer, setTargetOffer] = useState(context?.targetOffer ?? "");
  const [targetLocation, setTargetLocation] = useState(context?.targetLocation ?? "");
  const [conversionGoal, setConversionGoal] = useState(context?.conversionGoal ?? "");
  const [acceptableCpa, setAcceptableCpa] = useState(context?.acceptableCpa != null ? String(context.acceptableCpa) : "");
  const [notes, setNotes] = useState(context?.notes ?? "");

  const [saving, startSave] = useTransition();
  const [deleting, startDelete] = useTransition();
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  function handleSave() {
    setFeedback(null);
    startSave(async () => {
      const cpa = acceptableCpa.trim() !== "" ? parseFloat(acceptableCpa) : null;
      if (cpa !== null && (isNaN(cpa) || cpa < 0)) {
        setFeedback({ type: "error", message: "Acceptable CPA must be a non-negative number." });
        return;
      }

      const result = await upsertCampaignContext({
        brandId,
        campaignId,
        campaignName,
        purpose: purpose || null,
        targetAudience: targetAudience || null,
        targetOffer: targetOffer || null,
        targetLocation: targetLocation || null,
        conversionGoal: conversionGoal || null,
        acceptableCpa: cpa,
        notes: notes || null,
      });

      if (result.success) {
        setFeedback({ type: "success", message: "Context saved." });
        setTimeout(() => setFeedback(null), 2000);
      } else {
        setFeedback({ type: "error", message: result.error ?? "Failed to save." });
      }
    });
  }

  function handleDelete() {
    setFeedback(null);
    startDelete(async () => {
      await deleteCampaignContext(brandId, campaignId);
      setPurpose("");
      setTargetAudience("");
      setTargetOffer("");
      setTargetLocation("");
      setConversionGoal("");
      setAcceptableCpa("");
      setNotes("");
      setFeedback({ type: "success", message: "Context cleared." });
      setTimeout(() => {
        setFeedback(null);
        onClose();
      }, 1200);
    });
  }

  return (
    <div className="rounded-[18px] border border-amber-400/20 bg-[var(--glass-surface)] p-5 shadow-[0_20px_50px_-24px_var(--glass-shadow)] backdrop-blur-[16px]">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h4 className="text-[14px] font-[650] text-foreground">
          Campaign context
        </h4>
        <button
          onClick={onClose}
          className="flex size-7 items-center justify-center rounded-lg text-muted-foreground/50 hover:bg-[var(--glass-surface-strong)] hover:text-foreground transition-colors cursor-pointer"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label className={labelCn}>Purpose / Objective</label>
          <input
            type="text"
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            placeholder="e.g. Lead generation, Brand awareness"
            className={inputCn}
            maxLength={500}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className={labelCn}>Target audience</label>
          <input
            type="text"
            value={targetAudience}
            onChange={(e) => setTargetAudience(e.target.value)}
            placeholder="e.g. Homeowners in Manchester"
            className={inputCn}
            maxLength={500}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className={labelCn}>Target offer / service</label>
          <input
            type="text"
            value={targetOffer}
            onChange={(e) => setTargetOffer(e.target.value)}
            placeholder="e.g. CCTV installation"
            className={inputCn}
            maxLength={500}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className={labelCn}>Target location</label>
          <input
            type="text"
            value={targetLocation}
            onChange={(e) => setTargetLocation(e.target.value)}
            placeholder="e.g. Manchester, Greater Manchester"
            className={inputCn}
            maxLength={500}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className={labelCn}>Conversion goal</label>
          <input
            type="text"
            value={conversionGoal}
            onChange={(e) => setConversionGoal(e.target.value)}
            placeholder="e.g. Form submission, Phone call"
            className={inputCn}
            maxLength={500}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className={labelCn}>Acceptable CPA</label>
          <input
            type="number"
            value={acceptableCpa}
            onChange={(e) => setAcceptableCpa(e.target.value)}
            placeholder="e.g. 80"
            className={inputCn}
            min="0"
            step="0.01"
          />
        </div>

        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label className={labelCn}>Notes</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Any other context about this campaign..."
            className={textareaCn}
            rows={2}
            maxLength={2000}
          />
        </div>
      </div>

      <div className="mt-4 flex items-center gap-2 flex-wrap">
        <button
          onClick={handleSave}
          disabled={saving || deleting}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[12.5px] font-semibold transition-all cursor-pointer",
            "bg-amber-400/20 text-amber-400 border border-amber-400/30 hover:bg-amber-400/30",
            (saving || deleting) && "opacity-50 cursor-not-allowed",
          )}
        >
          <Save className="size-3.5" />
          {saving ? "Saving..." : "Save context"}
        </button>

        {context && (
          <button
            onClick={handleDelete}
            disabled={saving || deleting}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition-all cursor-pointer",
              "bg-transparent text-muted-foreground/50 border border-[var(--glass-border)] hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30",
              (saving || deleting) && "opacity-50 cursor-not-allowed",
            )}
          >
            <Trash2 className="size-3.5" />
            {deleting ? "Clearing..." : "Clear"}
          </button>
        )}

        {feedback && (
          <span
            className={cn(
              "ml-2 text-[12px] font-semibold",
              feedback.type === "success" ? "text-emerald-400" : "text-destructive",
            )}
          >
            {feedback.message}
          </span>
        )}
      </div>
    </div>
  );
}
