export type ChatbotDateRange = "1" | "7" | "30" | "90";

export interface BuildBrandAnalyticsContextInput {
  brandId?: string;
  range: ChatbotDateRange;
}

export interface SummaryRow {
  name: string;
  clicks?: number;
  impressions?: number;
  sessions?: number;
  cost?: number;
  conversions?: number;
  ctr?: string;
  position?: string;
}

export interface WeeklyTrend {
  weekStart: string;
  value: number;
}

export interface PlatformSummary {
  available: boolean;
  totalClicks?: number;
  totalImpressions?: number;
  totalSessions?: number;
  totalUsers?: number;
  totalEngagedSessions?: number;
  totalKeyEvents?: number;
  totalCost?: number;
  totalConversions?: number;
  ctr?: string;
  cpc?: string;
  cpa?: string;
  weeklyTrend?: WeeklyTrend[];
  topItems?: SummaryRow[];
}

export interface OverlapRow {
  keyword: string;
  scClicks: number;
  adsClicks: number;
  adsCost: number;
}

export interface InsightSummary {
  title: string;
  severity: string;
  category: string;
  status: string;
  recommendedAction: string;
}

export interface RuleSummary {
  name: string;
  metric: string;
  dataSourceType: string;
  isActive: boolean;
}

export interface BrandAnalyticsContext {
  brandName: string;
  brandId: string;
  startDate: string;
  endDate: string;
  rangeDays: number;
  connectedSources: string[];
  missingSources: string[];
  ga4: PlatformSummary;
  ga4LandingPages: SummaryRow[];
  searchConsole: PlatformSummary;
  googleAds: PlatformSummary;
  googleAdsCampaigns: SummaryRow[];
  paidOrganicOverlap: OverlapRow[];
  overlapAvailable: boolean;
  insights: InsightSummary[];
  rules: RuleSummary[];
}
