export interface CampaignContextData {
  id: string;
  campaignId: string;
  campaignName: string;
  purpose: string | null;
  targetAudience: string | null;
  targetOffer: string | null;
  targetLocation: string | null;
  conversionGoal: string | null;
  acceptableCpa: number | null;
  notes: string | null;
}

export interface AggregatedSearchTerm {
  searchTerm: string;
  campaignId: string;
  campaignName: string;
  adGroupId: string;
  adGroupName: string;
  matchType: string;
  clicks: number;
  impressions: number;
  cost: number;
  conversions: number;
  ctr: number;
  cpc: number;
  cpa: number | null;
  dayCount: number;
}

export interface AggregatedKeyword {
  keyword: string;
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
  cpc: number;
  cpa: number | null;
  qualityScore: number | null;
  dayCount: number;
}

export interface CampaignTotals {
  campaignId: string;
  campaignName: string;
  clicks: number;
  impressions: number;
  cost: number;
  conversions: number;
  ctr: number;
  cpc: number;
  cpa: number | null;
}

export type RecommendationType =
  | "add_negative"
  | "review_search_term"
  | "add_as_keyword"
  | "pause_keyword"
  | "remove_keyword"
  | "change_match_type";

export type RecommendationPriority = "high" | "medium" | "low";

export interface Recommendation {
  type: RecommendationType;
  priority: RecommendationPriority;
  campaignId: string;
  campaignName: string;
  adGroupId: string;
  adGroupName: string;
  term: string;
  matchType: string;
  suggestedMatchType: string | null;
  reason: string;
  score: number;
  clicks: number;
  impressions: number;
  cost: number;
  conversions: number;
  ctr: number;
  cpa: number | null;
  campaignAvgCpa: number | null;
  campaignAvgCtr: number;
  contextReason: string | null;
}

export interface CampaignSummary {
  campaignId: string;
  campaignName: string;
  totals: CampaignTotals;
  wastedSpend: number;
  negativeKeywordCount: number;
  reviewSearchTermCount: number;
  addAsKeywordCount: number;
  pauseRemoveCount: number;
  changeMatchTypeCount: number;
  topOpportunity: string;
  topRisk: string;
  context?: CampaignContextData;
}

export interface CampaignOptimizerResult {
  campaigns: CampaignSummary[];
  recommendations: Recommendation[];
  dateRange: { start: string; end: string };
  dataPointCount: number;
}

export type OptimizerDateRange = "7" | "30" | "90";
