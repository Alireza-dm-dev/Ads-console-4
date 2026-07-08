import type {
  AggregatedKeyword,
  AggregatedSearchTerm,
  CampaignContextData,
  CampaignOptimizerResult,
  CampaignSummary,
  CampaignTotals,
  Recommendation,
  RecommendationPriority,
  RecommendationType,
} from "./types";

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

function normalizeText(text: string): string {
  return text.trim().toLowerCase();
}

function clampScore(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}

function safeCtr(clicks: number, impressions: number): number {
  return impressions > 0 ? clicks / impressions : 0;
}

interface CampaignAverages {
  ctr: number;
  cpc: number;
  cpa: number | null;
}

function getCampaignAverages(
  campaignId: string,
  campaignTotals: CampaignTotals[],
): CampaignAverages {
  const c = campaignTotals.find((t) => t.campaignId === campaignId);
  if (!c) return { ctr: 0, cpc: 0, cpa: null };
  return { ctr: c.ctr, cpc: c.cpc, cpa: c.cpa };
}

// ---------------------------------------------------------------------------
// Campaign context helpers
// ---------------------------------------------------------------------------

function isPurposeAwareness(ctx: CampaignContextData | undefined): boolean {
  if (!ctx?.purpose) return false;
  return /\b(awareness|brand|traffic|reach|visibility|education)\b/i.test(ctx.purpose);
}

function isPurposeLeadGen(ctx: CampaignContextData | undefined): boolean {
  if (!ctx) return false;
  const text = [ctx.purpose, ctx.conversionGoal].filter(Boolean).join(" ");
  return /\b(lead|booking|call|quote|form|appointment|enquiry|inquiry|sign[\s-]?up|consultation|demo|trial)\b/i.test(text);
}

function getEffectiveCpaBenchmark(
  ctx: CampaignContextData | undefined,
  campaignAvgCpa: number | null,
): number | null {
  if (ctx?.acceptableCpa != null && ctx.acceptableCpa > 0) return ctx.acceptableCpa;
  return campaignAvgCpa;
}

function extractContextTerms(text: string | null | undefined): string[] {
  if (!text) return [];
  return text.toLowerCase()
    .split(/[\s,;|\/&+]+/)
    .map((w) => w.trim().replace(/[^a-z0-9]/g, ""))
    .filter((w) => w.length >= 3);
}

function termMatchesContextTarget(
  searchTerm: string,
  ctx: CampaignContextData | undefined,
): boolean {
  if (!ctx) return false;
  const targets = [
    ...extractContextTerms(ctx.targetOffer),
    ...extractContextTerms(ctx.targetLocation),
  ];
  if (targets.length === 0) return false;
  const normalized = searchTerm.toLowerCase();
  return targets.some((t) => normalized.includes(t));
}

function contextTargetLabel(ctx: CampaignContextData): string {
  const parts: string[] = [];
  if (ctx.targetOffer) parts.push(ctx.targetOffer);
  if (ctx.targetLocation) parts.push(ctx.targetLocation);
  return parts.join(", ");
}

// ---------------------------------------------------------------------------
// Bad intent detection
// ---------------------------------------------------------------------------

const BAD_INTENT_PATTERNS: { pattern: RegExp; label: string; conditional?: "premium_only" }[] = [
  { pattern: /\b(jobs?|career|careers|hiring|vacancy|vacancies|recruit|employment|salary|salaries|wage|wages)\b/i, label: "employment/job-seeking" },
  { pattern: /\btraining\b/i, label: "training/education" },
  { pattern: /\b(diy|do[\s-]?it[\s-]?yourself)\b/i, label: "DIY" },
  { pattern: /\bfree\b/i, label: "free/no-cost" },
  { pattern: /\b(template|templates|sample|samples|example|examples)\b/i, label: "template/sample" },
  { pattern: /\b(second[\s-]?hand|used|refurbished)\b/i, label: "second-hand" },
  { pattern: /\b(cheap|cheapest|budget|bargain)\b/i, label: "low-cost", conditional: "premium_only" },
  { pattern: /\b(what\s+is|how\s+to|guide|tutorial|wiki|definition|meaning|explained)\b/i, label: "informational" },
];

interface IntentMatch {
  label: string;
  pattern: string;
}

function detectBadIntent(
  searchTerm: string,
  ctx: CampaignContextData | undefined,
): IntentMatch | null {
  const normalized = searchTerm.toLowerCase();
  const isLeadGen = isPurposeLeadGen(ctx);

  for (const entry of BAD_INTENT_PATTERNS) {
    if (entry.conditional === "premium_only") {
      const purposeText = [ctx?.purpose, ctx?.targetOffer, ctx?.notes].filter(Boolean).join(" ").toLowerCase();
      const isPremium = /\b(premium|high[\s-]?end|luxury|professional|enterprise)\b/i.test(purposeText);
      if (!isPremium) continue;
    }

    if (entry.label === "informational" && !isLeadGen) continue;

    if (entry.pattern.test(normalized)) {
      return { label: entry.label, pattern: entry.pattern.source };
    }
  }

  return null;
}

function hasRelevanceMismatch(
  searchTerm: string,
  ctx: CampaignContextData | undefined,
): { mismatch: boolean; reason: string | null } {
  if (!ctx) return { mismatch: false, reason: null };
  const hasTargetInfo = (ctx.targetOffer != null && ctx.targetOffer.trim() !== "") ||
    (ctx.targetLocation != null && ctx.targetLocation.trim() !== "");
  if (!hasTargetInfo) return { mismatch: false, reason: null };

  const matchesTarget = termMatchesContextTarget(searchTerm, ctx);
  if (!matchesTarget) {
    const label = contextTargetLabel(ctx);
    return { mismatch: true, reason: `Search term does not match target: ${label}.` };
  }
  return { mismatch: false, reason: null };
}

function isStrongWaste(
  st: AggregatedSearchTerm,
  ctx: CampaignContextData | undefined,
  campaignAvg: CampaignAverages,
): { strong: boolean; reason: string | null } {
  const benchmark = getEffectiveCpaBenchmark(ctx, campaignAvg.cpa);

  if (benchmark !== null && st.cost > benchmark) {
    return {
      strong: true,
      reason: `Spent $${st.cost.toFixed(2)} with zero conversions — exceeds ${ctx?.acceptableCpa != null ? "acceptable" : "average"} CPA of $${benchmark.toFixed(2)}.`,
    };
  }

  if (st.clicks >= 10 && campaignAvg.ctr > 0 && st.ctr < campaignAvg.ctr * 0.3) {
    return {
      strong: true,
      reason: `${st.clicks} clicks with zero conversions and CTR ${(st.ctr * 100).toFixed(2)}% is less than 30% of campaign average ${(campaignAvg.ctr * 100).toFixed(2)}%.`,
    };
  }

  const noContextHighThreshold = campaignAvg.cpc > 0 ? campaignAvg.cpc * 20 : 50;
  if (!ctx && st.cost > noContextHighThreshold && st.clicks >= 10) {
    return {
      strong: true,
      reason: `Spent $${st.cost.toFixed(2)} across ${st.clicks} clicks with zero conversions — significant spend without campaign context set.`,
    };
  }

  return { strong: false, reason: null };
}

// ---------------------------------------------------------------------------
// Sort & score
// ---------------------------------------------------------------------------

const PRIORITY_ORDER: Record<RecommendationPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

function sortRecommendations(recs: Recommendation[]): Recommendation[] {
  return recs.sort((a, b) => {
    const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    if (pDiff !== 0) return pDiff;
    if (b.score !== a.score) return b.score - a.score;
    return b.cost - a.cost;
  });
}

function makeRec(
  type: RecommendationType,
  priority: RecommendationPriority,
  score: number,
  reason: string,
  source: {
    term: string;
    matchType: string;
    campaignId: string;
    campaignName: string;
    adGroupId: string;
    adGroupName: string;
    clicks: number;
    impressions: number;
    cost: number;
    conversions: number;
    ctr: number;
    cpa: number | null;
  },
  campaignAvg: CampaignAverages,
  suggestedMatchType: string | null = null,
  contextReason: string | null = null,
): Recommendation {
  return {
    type,
    priority,
    score: clampScore(score),
    reason,
    term: source.term,
    matchType: source.matchType,
    suggestedMatchType,
    campaignId: source.campaignId,
    campaignName: source.campaignName,
    adGroupId: source.adGroupId,
    adGroupName: source.adGroupName,
    clicks: source.clicks,
    impressions: source.impressions,
    cost: source.cost,
    conversions: source.conversions,
    ctr: source.ctr,
    cpa: source.cpa,
    campaignAvgCpa: campaignAvg.cpa,
    campaignAvgCtr: campaignAvg.ctr,
    contextReason,
  };
}

// ---------------------------------------------------------------------------
// Keyword existence check
// ---------------------------------------------------------------------------

function buildExactKeywordSet(keywords: AggregatedKeyword[]): Set<string> {
  const set = new Set<string>();
  for (const kw of keywords) {
    if (normalizeText(kw.matchType).includes("exact")) {
      set.add(`${kw.campaignId}|${kw.adGroupId}|${normalizeText(kw.keyword)}`);
    }
  }
  return set;
}

function isAlreadyExactKeyword(
  exactSet: Set<string>,
  campaignId: string,
  adGroupId: string,
  term: string,
): boolean {
  return exactSet.has(`${campaignId}|${adGroupId}|${normalizeText(term)}`);
}

// ---------------------------------------------------------------------------
// A. Negative keyword candidates
// ---------------------------------------------------------------------------

function findNegativeKeywordCandidates(
  searchTerms: AggregatedSearchTerm[],
  campaignTotals: CampaignTotals[],
  contexts: Map<string, CampaignContextData>,
): Recommendation[] {
  const recs: Recommendation[] = [];
  const seen = new Set<string>();

  for (const st of searchTerms) {
    const negKey = `add_negative|${st.campaignId}|${st.adGroupId}|${normalizeText(st.searchTerm)}`;
    const revKey = `review_search_term|${st.campaignId}|${st.adGroupId}|${normalizeText(st.searchTerm)}`;
    if (seen.has(negKey) || seen.has(revKey)) continue;

    const avg = getCampaignAverages(st.campaignId, campaignTotals);
    const ctx = contexts.get(st.campaignId);
    const awareness = isPurposeAwareness(ctx);
    const matchesTarget = termMatchesContextTarget(st.searchTerm, ctx);
    const src = {
      term: st.searchTerm,
      matchType: st.matchType,
      campaignId: st.campaignId,
      campaignName: st.campaignName,
      adGroupId: st.adGroupId,
      adGroupName: st.adGroupName,
      clicks: st.clicks,
      impressions: st.impressions,
      cost: st.cost,
      conversions: st.conversions,
      ctr: st.ctr,
      cpa: st.cpa,
    };

    // --- Zero-conversion search terms: require a stronger signal than just "clicks with no conversions" ---
    if (st.cost > 0 && st.conversions === 0 && st.clicks >= 3) {
      const intentMatch = detectBadIntent(st.searchTerm, ctx);
      const relevance = hasRelevanceMismatch(st.searchTerm, ctx);
      const waste = isStrongWaste(st, ctx, avg);

      // A. Bad intent detected → recommend negative
      if (intentMatch) {
        let priority: RecommendationPriority = "high";
        const reason = `Search term contains ${intentMatch.label} intent ("${st.searchTerm}") — spent $${st.cost.toFixed(2)} with ${st.clicks} clicks and zero conversions.`;
        let ctxReason = `Detected ${intentMatch.label} intent, which conflicts with campaign goal.`;

        if (awareness) {
          priority = "medium";
          ctxReason += " Campaign is awareness-focused, so priority is reduced.";
        }

        const score = (avg.cpc > 0 ? (st.cost / avg.cpc) * 10 : st.cost * 5) * 1.3;
        recs.push(makeRec("add_negative", priority, score, reason, src, avg, null, ctxReason));
        seen.add(negKey);
        continue;
      }

      // B. Relevance mismatch → recommend negative
      if (relevance.mismatch) {
        let priority: RecommendationPriority = awareness ? "medium" : "high";
        const reason = `Spent $${st.cost.toFixed(2)} with ${st.clicks} clicks and zero conversions. ${relevance.reason}`;
        let ctxReason = relevance.reason!;

        if (awareness) {
          ctxReason += " Campaign is awareness-focused, so priority is reduced.";
          priority = "medium";
        }

        const score = (avg.cpc > 0 ? (st.cost / avg.cpc) * 10 : st.cost * 5) * 1.2;
        recs.push(makeRec("add_negative", priority, score, reason, src, avg, null, ctxReason));
        seen.add(negKey);
        continue;
      }

      // C. Strong waste signal → recommend negative even if term appears relevant
      if (waste.strong && !matchesTarget) {
        const priority: RecommendationPriority = awareness ? "medium" : "high";
        const reason = waste.reason!;
        const ctxReason = awareness
          ? "Campaign is awareness-focused — negative still recommended due to significant waste."
          : null;

        const score = avg.cpc > 0 ? (st.cost / avg.cpc) * 10 : st.cost * 5;
        recs.push(makeRec("add_negative", priority, score, reason, src, avg, null, ctxReason));
        seen.add(negKey);
        continue;
      }

      // D. Strong waste but term matches target → review, don't exclude
      if (waste.strong && matchesTarget) {
        const label = contextTargetLabel(ctx!);
        const reason = `Relevant search term matching "${label}" — spent $${st.cost.toFixed(2)} with ${st.clicks} clicks and zero conversions. Investigate landing page, offer, or conversion tracking before excluding.`;
        const ctxReason = `Term matches campaign target but shows no conversions. Review conversion path — do not exclude yet.`;
        const score = avg.cpc > 0 ? (st.cost / avg.cpc) * 5 : st.cost * 3;

        recs.push(makeRec("review_search_term", "high", score, reason, src, avg, null, ctxReason));
        seen.add(revKey);
        continue;
      }

      // E. No strong signal detected — for relevant terms, suggest review; for ambiguous terms without context, also suggest review
      if (matchesTarget) {
        const label = contextTargetLabel(ctx!);
        const reason = `Relevant search term matching "${label}" with $${st.cost.toFixed(2)} spend and zero conversions. Review landing page or conversion path before excluding.`;
        const ctxReason = "Term appears relevant to campaign target. Zero conversions may indicate landing page, tracking, or offer issues — not a bad keyword.";
        const score = st.cost * 2;

        recs.push(makeRec("review_search_term", "medium", score, reason, src, avg, null, ctxReason));
        seen.add(revKey);
        continue;
      }

      // F. No context at all → be conservative, prefer review for ambiguous terms
      if (!ctx) {
        const noContextWasteThreshold = avg.cpc > 0 ? avg.cpc * 20 : 50;
        if (st.cost > noContextWasteThreshold) {
          const reason = `Spent $${st.cost.toFixed(2)} with ${st.clicks} clicks and zero conversions. No campaign context set — add context for more accurate recommendations.`;
          const ctxReason = "No campaign context configured. Recommending review instead of exclusion — set campaign purpose, target offer, and acceptable CPA for smarter analysis.";
          const score = st.cost * 2;

          recs.push(makeRec("review_search_term", "medium", score, reason, src, avg, null, ctxReason));
          seen.add(revKey);
        }
        continue;
      }

      // G. Has context but term is ambiguous (no target match, no bad intent, no strong waste) → low-priority review
      if (st.clicks >= 5 && st.cost > (avg.cpc > 0 ? avg.cpc * 5 : 10)) {
        const reason = `$${st.cost.toFixed(2)} spent with ${st.clicks} clicks and zero conversions. Term relevance is unclear — review before deciding.`;
        const ctxReason = "No clear intent mismatch or relevance match detected. Manual review recommended.";
        const score = st.cost;

        recs.push(makeRec("review_search_term", "low", score, reason, src, avg, null, ctxReason));
        seen.add(revKey);
      }

      continue;
    }

    // --- Very low CTR with meaningful impressions (requires additional signal beyond just no conversions) ---
    if (st.impressions >= 50 && avg.ctr > 0 && st.ctr < avg.ctr * 0.3 && st.conversions === 0) {
      const relevance = hasRelevanceMismatch(st.searchTerm, ctx);
      const intentMatch = detectBadIntent(st.searchTerm, ctx);

      if (intentMatch || relevance.mismatch) {
        let score = st.impressions / 100;
        let reason = `CTR ${(st.ctr * 100).toFixed(2)}% is less than 30% of campaign average ${(avg.ctr * 100).toFixed(2)}% with ${st.impressions} impressions and no conversions.`;
        let ctxReason: string | null = null;

        if (intentMatch) {
          ctxReason = `Detected ${intentMatch.label} intent.`;
          reason += ` ${ctxReason}`;
          score *= 1.3;
        } else if (relevance.mismatch) {
          ctxReason = relevance.reason;
          reason += ` ${relevance.reason}`;
          score *= 1.2;
        }

        recs.push(makeRec("add_negative", "medium", score, reason, src, avg, null, ctxReason));
        seen.add(negKey);
      } else if (!matchesTarget && !awareness) {
        const score = st.impressions / 100;
        const reason = `CTR ${(st.ctr * 100).toFixed(2)}% is less than 30% of campaign average ${(avg.ctr * 100).toFixed(2)}% with ${st.impressions} impressions and no conversions. Review whether this term is relevant.`;
        recs.push(makeRec("review_search_term", "low", score, reason, src, avg, null, null));
        seen.add(revKey);
      }
      continue;
    }

    // --- Very high CPA vs benchmark (has conversions but too expensive) ---
    if (st.conversions > 0 && st.cpa !== null) {
      const benchmark = getEffectiveCpaBenchmark(ctx, avg.cpa);
      const multiplier = (ctx?.acceptableCpa != null && ctx.acceptableCpa > 0) ? 1.5 : 3;

      if (benchmark !== null && st.cpa > benchmark * multiplier && st.cost > (avg.cpc > 0 ? avg.cpc * 5 : 5)) {
        const ratio = st.cpa / benchmark;
        let priority: RecommendationPriority = "medium";
        let reason: string;
        let ctxReason: string | null = null;

        if (ctx?.acceptableCpa != null && ctx.acceptableCpa > 0) {
          if (st.cpa > ctx.acceptableCpa * 2) priority = "high";
          reason = `CPA $${st.cpa.toFixed(2)} is ${ratio.toFixed(1)}x the acceptable CPA of $${ctx.acceptableCpa.toFixed(2)}.`;
          ctxReason = `Judged against campaign acceptable CPA target of $${ctx.acceptableCpa.toFixed(2)}.`;
        } else {
          reason = `CPA $${st.cpa.toFixed(2)} is ${ratio.toFixed(1)}x the campaign average of $${benchmark.toFixed(2)}.`;
        }

        recs.push(makeRec("add_negative", priority, ratio * 20, reason, src, avg, null, ctxReason));
        seen.add(negKey);
      }
    }
  }

  // --- Cross-ad-group repeat poor performers (also requires stronger signal now) ---
  const termAcrossGroups = new Map<string, {
    campaignId: string;
    campaignName: string;
    term: string;
    adGroupIds: Set<string>;
    totalCost: number;
    totalClicks: number;
    totalImpressions: number;
    totalConversions: number;
    entries: AggregatedSearchTerm[];
  }>();

  for (const st of searchTerms) {
    if (st.conversions > 0) continue;
    const crossKey = `${st.campaignId}|${normalizeText(st.searchTerm)}`;
    const existing = termAcrossGroups.get(crossKey);
    if (existing) {
      existing.adGroupIds.add(st.adGroupId);
      existing.totalCost += st.cost;
      existing.totalClicks += st.clicks;
      existing.totalImpressions += st.impressions;
      existing.entries.push(st);
    } else {
      termAcrossGroups.set(crossKey, {
        campaignId: st.campaignId,
        campaignName: st.campaignName,
        term: st.searchTerm,
        adGroupIds: new Set([st.adGroupId]),
        totalCost: st.cost,
        totalClicks: st.clicks,
        totalImpressions: st.impressions,
        totalConversions: 0,
        entries: [st],
      });
    }
  }

  for (const group of termAcrossGroups.values()) {
    if (group.adGroupIds.size < 2 || group.totalCost <= 5) continue;
    const groupNegKey = `add_negative|${group.campaignId}|_cross_|${normalizeText(group.term)}`;
    const groupRevKey = `review_search_term|${group.campaignId}|_cross_|${normalizeText(group.term)}`;
    if (seen.has(groupNegKey) || seen.has(groupRevKey)) continue;

    const avg = getCampaignAverages(group.campaignId, campaignTotals);
    const ctx = contexts.get(group.campaignId);
    const awareness = isPurposeAwareness(ctx);
    const intentMatch = detectBadIntent(group.term, ctx);
    const relevance = hasRelevanceMismatch(group.term, ctx);
    const matchesTarget = termMatchesContextTarget(group.term, ctx);

    const first = group.entries[0];
    const crossSrc = {
      term: group.term,
      matchType: first.matchType,
      campaignId: group.campaignId,
      campaignName: group.campaignName,
      adGroupId: "_cross_",
      adGroupName: `${group.adGroupIds.size} ad groups`,
      clicks: group.totalClicks,
      impressions: group.totalImpressions,
      cost: group.totalCost,
      conversions: 0,
      ctr: safeCtr(group.totalClicks, group.totalImpressions),
      cpa: null as number | null,
    };

    if (intentMatch || relevance.mismatch) {
      let priority: RecommendationPriority = "high";
      let reason = `Appears in ${group.adGroupIds.size} ad groups with $${group.totalCost.toFixed(2)} total spend and zero conversions.`;
      let ctxReason: string | null = null;

      if (intentMatch) {
        reason += ` Detected ${intentMatch.label} intent.`;
        ctxReason = `Detected ${intentMatch.label} intent.`;
      } else if (relevance.mismatch) {
        reason += ` ${relevance.reason}`;
        ctxReason = relevance.reason;
      }

      if (awareness) {
        priority = "medium";
        ctxReason = (ctxReason ?? "") + " Campaign is awareness-focused — priority reduced.";
      }

      recs.push(makeRec("add_negative", priority, group.totalCost * 5, reason, crossSrc, avg, null, ctxReason));
      seen.add(groupNegKey);
    } else if (matchesTarget) {
      const label = contextTargetLabel(ctx!);
      const reason = `Appears in ${group.adGroupIds.size} ad groups with $${group.totalCost.toFixed(2)} total spend and zero conversions. Term matches campaign target "${label}" — review conversion path before excluding.`;
      const ctxReason = "Cross-ad-group term matches campaign target. Investigate landing page or tracking before excluding.";

      recs.push(makeRec("review_search_term", "high", group.totalCost * 3, reason, crossSrc, avg, null, ctxReason));
      seen.add(groupRevKey);
    } else {
      const benchmark = getEffectiveCpaBenchmark(ctx, avg.cpa);
      const hasStrongWaste = benchmark !== null && group.totalCost > benchmark;
      const noContext = !ctx;

      if (hasStrongWaste && !awareness) {
        const reason = `Appears in ${group.adGroupIds.size} ad groups with $${group.totalCost.toFixed(2)} total spend and zero conversions — exceeds CPA benchmark.`;
        recs.push(makeRec("add_negative", "medium", group.totalCost * 4, reason, crossSrc, avg, null, null));
        seen.add(groupNegKey);
      } else {
        const reason = `Appears in ${group.adGroupIds.size} ad groups with $${group.totalCost.toFixed(2)} total spend and zero conversions.${noContext ? " No campaign context set — add context for smarter analysis." : " Review whether this term is relevant."}`;
        const ctxReason = noContext
          ? "No campaign context configured. Recommending review instead of exclusion."
          : null;
        recs.push(makeRec("review_search_term", "medium", group.totalCost * 2, reason, crossSrc, avg, null, ctxReason));
        seen.add(groupRevKey);
      }
    }
  }

  return recs;
}

// ---------------------------------------------------------------------------
// B. Add search term as keyword
// ---------------------------------------------------------------------------

function findAddAsKeywordCandidates(
  searchTerms: AggregatedSearchTerm[],
  keywords: AggregatedKeyword[],
  campaignTotals: CampaignTotals[],
  contexts: Map<string, CampaignContextData>,
): Recommendation[] {
  const recs: Recommendation[] = [];
  const exactSet = buildExactKeywordSet(keywords);
  const seen = new Set<string>();

  for (const st of searchTerms) {
    const key = `add_as_keyword|${st.campaignId}|${st.adGroupId}|${normalizeText(st.searchTerm)}`;
    if (seen.has(key)) continue;

    const avg = getCampaignAverages(st.campaignId, campaignTotals);
    const ctx = contexts.get(st.campaignId);
    const awareness = isPurposeAwareness(ctx);
    const matchesTarget = termMatchesContextTarget(st.searchTerm, ctx);
    const src = {
      term: st.searchTerm,
      matchType: st.matchType,
      campaignId: st.campaignId,
      campaignName: st.campaignName,
      adGroupId: st.adGroupId,
      adGroupName: st.adGroupName,
      clicks: st.clicks,
      impressions: st.impressions,
      cost: st.cost,
      conversions: st.conversions,
      ctr: st.ctr,
      cpa: st.cpa,
    };

    // Rule 1: Has conversions and not already exact keyword
    if (st.conversions >= 1 && !isAlreadyExactKeyword(exactSet, st.campaignId, st.adGroupId, st.searchTerm)) {
      const cpaBenchmark = getEffectiveCpaBenchmark(ctx, avg.cpa);

      // Sub-rule: low CPA vs benchmark
      if (cpaBenchmark !== null && st.cpa !== null && st.cpa < cpaBenchmark * 0.7) {
        let score = (1 - st.cpa / cpaBenchmark) * 100;
        let reason: string;
        let ctxReason: string | null = null;

        if (ctx?.acceptableCpa != null && ctx.acceptableCpa > 0) {
          reason = `${st.conversions} conversion${st.conversions !== 1 ? "s" : ""} at $${st.cpa.toFixed(2)} CPA — ${((1 - st.cpa / cpaBenchmark) * 100).toFixed(0)}% below acceptable CPA of $${ctx.acceptableCpa.toFixed(2)}. Not yet an exact-match keyword.`;
          ctxReason = `CPA judged against campaign acceptable CPA of $${ctx.acceptableCpa.toFixed(2)}.`;
        } else {
          reason = `${st.conversions} conversion${st.conversions !== 1 ? "s" : ""} at $${st.cpa.toFixed(2)} CPA — ${((1 - st.cpa / cpaBenchmark) * 100).toFixed(0)}% below campaign average of $${cpaBenchmark.toFixed(2)}. Not yet an exact-match keyword.`;
        }

        if (matchesTarget) {
          const label = contextTargetLabel(ctx!);
          const note = `Matches campaign target: ${label}.`;
          ctxReason = ctxReason ? `${ctxReason} ${note}` : note;
          reason += ` ${note}`;
          score *= 1.2;
        }

        recs.push(makeRec("add_as_keyword", "high", score, reason, src, avg, null, ctxReason));
      } else {
        let score = st.conversions * 30 + st.clicks * 2;
        let reason = `${st.conversions} conversion${st.conversions !== 1 ? "s" : ""} from ${st.clicks} clicks. Not yet an exact-match keyword in this ad group.`;
        let ctxReason: string | null = null;

        if (matchesTarget) {
          const label = contextTargetLabel(ctx!);
          const note = `Matches campaign target: ${label}.`;
          ctxReason = note;
          reason += ` ${note}`;
          score *= 1.2;
        }

        recs.push(makeRec("add_as_keyword", "high", score, reason, src, avg, null, ctxReason));
      }
      seen.add(key);
      continue;
    }

    // Rule 2: Strong CTR, no conversions yet
    if (st.clicks >= 5 && avg.ctr > 0 && st.ctr > avg.ctr * 1.5 && st.conversions === 0) {
      let priority: RecommendationPriority = "medium";
      let score = (st.ctr / avg.ctr) * 30;
      let reason = `CTR ${(st.ctr * 100).toFixed(2)}% is ${(st.ctr / avg.ctr).toFixed(1)}x the campaign average with ${st.clicks} clicks. No conversions yet, but strong engagement.`;
      let ctxReason: string | null = null;

      if (awareness) {
        priority = "high";
        ctxReason = "Campaign is marked as awareness — strong CTR is the primary success signal.";
        reason += ` ${ctxReason}`;
        score *= 1.3;
      }

      if (matchesTarget) {
        const label = contextTargetLabel(ctx!);
        const note = `Matches campaign target: ${label}.`;
        ctxReason = ctxReason ? `${ctxReason} ${note}` : note;
        reason += ` ${note}`;
        score *= 1.2;
      }

      recs.push(makeRec("add_as_keyword", priority, score, reason, src, avg, null, ctxReason));
      seen.add(key);
    }
  }

  return recs;
}

// ---------------------------------------------------------------------------
// C. Keyword changes
// ---------------------------------------------------------------------------

function findKeywordChanges(
  keywords: AggregatedKeyword[],
  searchTerms: AggregatedSearchTerm[],
  campaignTotals: CampaignTotals[],
  contexts: Map<string, CampaignContextData>,
): Recommendation[] {
  const recs: Recommendation[] = [];
  const seen = new Set<string>();

  // Build search-term-to-keyword lookup for broad match analysis
  const searchTermsByKeywordGroup = new Map<string, AggregatedSearchTerm[]>();
  for (const st of searchTerms) {
    const groupKey = `${st.campaignId}|${st.adGroupId}`;
    const existing = searchTermsByKeywordGroup.get(groupKey);
    if (existing) {
      existing.push(st);
    } else {
      searchTermsByKeywordGroup.set(groupKey, [st]);
    }
  }

  for (const kw of keywords) {
    const baseKey = `${kw.campaignId}|${kw.adGroupId}|${normalizeText(kw.keyword)}|${normalizeText(kw.matchType)}`;
    const avg = getCampaignAverages(kw.campaignId, campaignTotals);
    const ctx = contexts.get(kw.campaignId);
    const awareness = isPurposeAwareness(ctx);
    const src = {
      term: kw.keyword,
      matchType: kw.matchType,
      campaignId: kw.campaignId,
      campaignName: kw.campaignName,
      adGroupId: kw.adGroupId,
      adGroupName: kw.adGroupName,
      clicks: kw.clicks,
      impressions: kw.impressions,
      cost: kw.cost,
      conversions: kw.conversions,
      ctr: kw.ctr,
      cpa: kw.cpa,
    };

    // Rule 1: Zero conversions with significant spend
    if (kw.conversions === 0 && kw.clicks >= 5 && avg.cpc > 0 && kw.cost > avg.cpc * 10) {
      const ruleKey = `pause_keyword|${baseKey}`;
      if (!seen.has(ruleKey)) {
        if (awareness && avg.ctr > 0 && kw.ctr >= avg.ctr * 0.5) {
          // Skip — CTR is decent for an awareness campaign
        } else {
          let priority: RecommendationPriority = "high";
          let reason = `$${kw.cost.toFixed(2)} spent (${(kw.cost / avg.cpc).toFixed(0)}x avg CPC) with ${kw.clicks} clicks and zero conversions.`;
          let ctxReason: string | null = null;

          if (awareness) {
            priority = "medium";
            ctxReason = "Campaign is marked as awareness — low conversions alone are not treated as a pause signal.";
            reason += ` ${ctxReason}`;
          }

          const score = avg.cpc > 0 ? (kw.cost / avg.cpc) * 5 : kw.cost * 3;
          recs.push(makeRec("pause_keyword", priority, score, reason, src, avg, null, ctxReason));
          seen.add(ruleKey);
          continue;
        }
      }
    }

    // Rule 2: Very low CTR
    if (kw.impressions >= 100 && avg.ctr > 0 && kw.ctr < avg.ctr * 0.2 && kw.conversions === 0) {
      const ruleKey = `pause_keyword|${baseKey}`;
      if (!seen.has(ruleKey)) {
        const score = kw.impressions / 50;
        recs.push(makeRec(
          "pause_keyword", "medium", score,
          `CTR ${(kw.ctr * 100).toFixed(2)}% is less than 20% of campaign average ${(avg.ctr * 100).toFixed(2)}% with ${kw.impressions} impressions.`,
          src, avg,
        ));
        seen.add(ruleKey);
        continue;
      }
    }

    // Rule 3: Extreme CPA
    if (kw.conversions > 0 && kw.cpa !== null) {
      const benchmark = getEffectiveCpaBenchmark(ctx, avg.cpa);
      const multiplier = (ctx?.acceptableCpa != null && ctx.acceptableCpa > 0) ? 2 : 4;

      if (benchmark !== null && kw.cpa > benchmark * multiplier) {
        const ruleKey = `pause_keyword|${baseKey}`;
        if (!seen.has(ruleKey)) {
          const ratio = kw.cpa / benchmark;
          let priority: RecommendationPriority = "medium";
          let reason: string;
          let ctxReason: string | null = null;

          if (ctx?.acceptableCpa != null && ctx.acceptableCpa > 0) {
            if (kw.cpa > ctx.acceptableCpa * 3) priority = "high";
            reason = `CPA $${kw.cpa.toFixed(2)} is ${ratio.toFixed(1)}x the acceptable CPA of $${ctx.acceptableCpa.toFixed(2)}.`;
            ctxReason = `Judged against campaign acceptable CPA target of $${ctx.acceptableCpa.toFixed(2)}.`;
          } else {
            reason = `CPA $${kw.cpa.toFixed(2)} is ${ratio.toFixed(1)}x the campaign average of $${benchmark.toFixed(2)}.`;
          }

          recs.push(makeRec("pause_keyword", priority, ratio * 15, reason, src, avg, null, ctxReason));
          seen.add(ruleKey);
          continue;
        }
      }
    }

    // Rule 4: Broad match generating mostly poor search terms
    if (normalizeText(kw.matchType).includes("broad")) {
      const groupKey = `${kw.campaignId}|${kw.adGroupId}`;
      const relatedTerms = searchTermsByKeywordGroup.get(groupKey) ?? [];
      if (relatedTerms.length > 0) {
        const badTerms = relatedTerms.filter((st) => st.conversions === 0 && st.cost > 0);
        const badRatio = badTerms.length / relatedTerms.length;
        const totalBadCost = badTerms.reduce((sum, st) => sum + st.cost, 0);

        if (badRatio > 0.8 && totalBadCost > 10) {
          const ruleKey = `change_match_type|${baseKey}`;
          if (!seen.has(ruleKey)) {
            const score = badRatio * 60 + totalBadCost;
            recs.push(makeRec(
              "change_match_type", "high", score,
              `${(badRatio * 100).toFixed(0)}% of search terms in this ad group have zero conversions ($${totalBadCost.toFixed(2)} wasted). Consider switching from Broad to Phrase match.`,
              src, avg, "Phrase match",
            ));
            seen.add(ruleKey);
            continue;
          }
        }
      }
    }

    // Rule 5: Exact match with no impressions
    if (normalizeText(kw.matchType).includes("exact") && kw.impressions < 10 && kw.dayCount >= 7) {
      const ruleKey = `remove_keyword|${baseKey}`;
      if (!seen.has(ruleKey)) {
        const score = 20 + kw.dayCount;
        recs.push(makeRec(
          "remove_keyword", "low", score,
          `Only ${kw.impressions} impressions over ${kw.dayCount} days. This exact-match keyword is not generating meaningful traffic.`,
          src, avg,
        ));
        seen.add(ruleKey);
      }
    }
  }

  return recs;
}

// ---------------------------------------------------------------------------
// Campaign summaries
// ---------------------------------------------------------------------------

function buildCampaignSummaries(
  campaignTotals: CampaignTotals[],
  recommendations: Recommendation[],
  contexts: Map<string, CampaignContextData>,
): CampaignSummary[] {
  const recsByCampaign = new Map<string, Recommendation[]>();
  for (const rec of recommendations) {
    const existing = recsByCampaign.get(rec.campaignId);
    if (existing) {
      existing.push(rec);
    } else {
      recsByCampaign.set(rec.campaignId, [rec]);
    }
  }

  return campaignTotals.map((totals) => {
    const campaignRecs = recsByCampaign.get(totals.campaignId) ?? [];

    const negatives = campaignRecs.filter((r) => r.type === "add_negative");
    const reviews = campaignRecs.filter((r) => r.type === "review_search_term");
    const adds = campaignRecs.filter((r) => r.type === "add_as_keyword");
    const pauses = campaignRecs.filter((r) => r.type === "pause_keyword" || r.type === "remove_keyword");
    const matchChanges = campaignRecs.filter((r) => r.type === "change_match_type");

    const wastedSpend = negatives.reduce((sum, r) => sum + r.cost, 0);

    const topOpp = adds.length > 0
      ? `Add "${adds[0].term}" as a keyword — ${adds[0].reason}`
      : "No keyword addition opportunities found.";

    const topRisk = negatives.length > 0
      ? `"${negatives[0].term}" — ${negatives[0].reason}`
      : reviews.length > 0
        ? `"${reviews[0].term}" needs review — ${reviews[0].reason}`
        : "No negative keyword candidates found.";

    return {
      campaignId: totals.campaignId,
      campaignName: totals.campaignName,
      totals,
      wastedSpend: Math.round(wastedSpend * 100) / 100,
      negativeKeywordCount: negatives.length,
      reviewSearchTermCount: reviews.length,
      addAsKeywordCount: adds.length,
      pauseRemoveCount: pauses.length,
      changeMatchTypeCount: matchChanges.length,
      topOpportunity: topOpp,
      topRisk: topRisk,
      context: contexts.get(totals.campaignId),
    };
  });
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

export function buildCampaignOptimizerResult(input: {
  searchTerms: AggregatedSearchTerm[];
  keywords: AggregatedKeyword[];
  campaignTotals: CampaignTotals[];
  contexts: Map<string, CampaignContextData>;
  dateRange: { start: string; end: string };
  dataPointCount: number;
}): CampaignOptimizerResult {
  const { searchTerms, keywords, campaignTotals, contexts, dateRange, dataPointCount } = input;

  // Only include campaigns with impressions > 0 in the selected range
  const campaignLevelIds = new Set(campaignTotals.map((c) => c.campaignId));
  const activeCampaignTotals = campaignTotals.filter((c) => c.impressions > 0);
  const visibleCampaignIds = new Set(activeCampaignTotals.map((c) => c.campaignId));

  // Fallback: campaigns with no campaign-level row but child rows with impressions > 0
  for (const st of searchTerms) {
    if (!campaignLevelIds.has(st.campaignId) && st.impressions > 0) {
      visibleCampaignIds.add(st.campaignId);
    }
  }
  for (const kw of keywords) {
    if (!campaignLevelIds.has(kw.campaignId) && kw.impressions > 0) {
      visibleCampaignIds.add(kw.campaignId);
    }
  }

  // Synthesize CampaignTotals for child-only visible campaigns
  const childOnlyCampaignIds = new Set<string>();
  for (const id of visibleCampaignIds) {
    if (!campaignLevelIds.has(id)) childOnlyCampaignIds.add(id);
  }

  if (childOnlyCampaignIds.size > 0) {
    const synth = new Map<string, { name: string; clicks: number; impressions: number; cost: number; conversions: number; fromSearchTerms: boolean }>();

    for (const st of searchTerms) {
      if (!childOnlyCampaignIds.has(st.campaignId)) continue;
      const existing = synth.get(st.campaignId);
      if (existing) {
        existing.clicks += st.clicks;
        existing.impressions += st.impressions;
        existing.cost += st.cost;
        existing.conversions += st.conversions;
        if (st.campaignName !== `Campaign ${st.campaignId}`) existing.name = st.campaignName;
      } else {
        synth.set(st.campaignId, {
          name: st.campaignName, clicks: st.clicks, impressions: st.impressions,
          cost: st.cost, conversions: st.conversions, fromSearchTerms: true,
        });
      }
    }

    for (const kw of keywords) {
      if (!childOnlyCampaignIds.has(kw.campaignId)) continue;
      const existing = synth.get(kw.campaignId);
      if (existing?.fromSearchTerms) continue;
      if (existing) {
        existing.clicks += kw.clicks;
        existing.impressions += kw.impressions;
        existing.cost += kw.cost;
        existing.conversions += kw.conversions;
        if (kw.campaignName !== `Campaign ${kw.campaignId}`) existing.name = kw.campaignName;
      } else {
        synth.set(kw.campaignId, {
          name: kw.campaignName, clicks: kw.clicks, impressions: kw.impressions,
          cost: kw.cost, conversions: kw.conversions, fromSearchTerms: false,
        });
      }
    }

    for (const [campaignId, d] of synth) {
      activeCampaignTotals.push({
        campaignId,
        campaignName: d.name,
        clicks: d.clicks,
        impressions: d.impressions,
        cost: d.cost,
        conversions: d.conversions,
        ctr: d.impressions > 0 ? d.clicks / d.impressions : 0,
        cpc: d.clicks > 0 ? d.cost / d.clicks : 0,
        cpa: d.conversions > 0 ? d.cost / d.conversions : null,
      });
    }
  }

  // Filter child data to visible campaigns only
  const filteredSearchTerms = searchTerms.filter((st) => visibleCampaignIds.has(st.campaignId));
  const filteredKeywords = keywords.filter((kw) => visibleCampaignIds.has(kw.campaignId));

  const negativeRecs = findNegativeKeywordCandidates(filteredSearchTerms, activeCampaignTotals, contexts);
  const addRecs = findAddAsKeywordCandidates(filteredSearchTerms, filteredKeywords, activeCampaignTotals, contexts);
  const keywordChangeRecs = findKeywordChanges(filteredKeywords, filteredSearchTerms, activeCampaignTotals, contexts);

  const allRecs = sortRecommendations([...negativeRecs, ...addRecs, ...keywordChangeRecs]);
  const campaigns = buildCampaignSummaries(activeCampaignTotals, allRecs, contexts);

  return {
    campaigns,
    recommendations: allRecs,
    dateRange,
    dataPointCount,
  };
}
