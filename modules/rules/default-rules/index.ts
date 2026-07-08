import type { RuleConfigV3 } from "../types";

export interface DefaultRuleTemplate {
  name: string;
  description: string;
  insightLabel: string;
  config: RuleConfigV3;
}

export const defaultRules: DefaultRuleTemplate[] = [
  {
    name: "Paid spend up, GA4 key events flat",
    description:
      "Fires when Google Ads spend increases by more than 5% but GA4 key events do not increase — signals wasted ad budget.",
    insightLabel: "Wasted spend risk",
    config: {
      version: 3,
      tier: "CRITICAL",
      severity: "high",
      sources: ["GOOGLE_ADS", "GA4"],
      periods: [7, 30],
      conditions: [
        { metric: "spend", operator: ">", value: 5, baseline: "previous_period" },
        { metric: "keyEvents", operator: "<=", value: 0, baseline: "previous_period" },
      ],
    },
  },
  {
    name: "Conversions drop, traffic stable",
    description:
      "Fires when Google Ads conversions drop by more than 10% while clicks stay within ±5% — indicates a conversion path issue, not a traffic issue.",
    insightLabel: "Conversion path degradation",
    config: {
      version: 3,
      tier: "CRITICAL",
      severity: "high",
      sources: ["GOOGLE_ADS", "GA4"],
      periods: [7, 30],
      conditions: [
        { metric: "clicks", operator: "≈", value: 5, baseline: "previous_period" },
        { metric: "conversions", operator: "<", value: 10, baseline: "previous_period" },
      ],
    },
  },
  {
    name: "High spend, low conversion campaigns",
    description:
      "Fires when spend increases by more than 10% but conversions drop or stay flat — high-spend campaigns with declining efficiency.",
    insightLabel: "Campaign efficiency alert",
    config: {
      version: 3,
      tier: "CRITICAL",
      severity: "critical",
      sources: ["GOOGLE_ADS"],
      periods: [7, 30, 90],
      conditions: [
        { metric: "spend", operator: ">", value: 10, baseline: "previous_period" },
        { metric: "conversions", operator: "<", value: 10, baseline: "previous_period" },
      ],
    },
  },
  {
    name: "Impressions up, CTR down (Search Console)",
    description:
      "Fires when Search Console impressions increase by more than 10% but CTR drops by more than 5% — growing visibility with declining click-through.",
    insightLabel: "CTR erosion despite visibility gains",
    config: {
      version: 3,
      tier: "GROWTH",
      severity: "medium",
      sources: ["SEARCH_CONSOLE"],
      periods: [7, 30],
      conditions: [
        { metric: "impressions", operator: ">", value: 10, baseline: "previous_period" },
        { metric: "ctr", operator: "<", value: 5, baseline: "previous_period" },
      ],
    },
  },
  {
    name: "GA4 traffic up, engagement down",
    description:
      "Fires when GA4 sessions increase by more than 10% but engagement rate drops by more than 5% — attracting lower-quality traffic.",
    insightLabel: "Traffic quality degradation",
    config: {
      version: 3,
      tier: "GROWTH",
      severity: "medium",
      sources: ["GA4"],
      periods: [7, 30],
      conditions: [
        { metric: "sessions", operator: ">", value: 10, baseline: "previous_period" },
        { metric: "engagementRate", operator: "<", value: 5, baseline: "previous_period" },
      ],
    },
  },
  {
    name: "Landing page traffic up, key events down",
    description:
      "Fires when landing page sessions increase by more than 10% but key events drop by more than 10% — traffic growth not converting.",
    insightLabel: "Landing page conversion drop",
    config: {
      version: 3,
      tier: "DIAGNOSTIC",
      severity: "medium",
      sources: ["GA4"],
      periods: [7, 30],
      conditions: [
        { metric: "landing_page_sessions", operator: ">", value: 10, baseline: "previous_period" },
        { metric: "keyEvents", operator: "<", value: 10, baseline: "previous_period" },
      ],
    },
  },
  {
    name: "Ranking improves, clicks flat",
    description:
      "Fires when average position improves (decreases) by more than 10% but clicks change stays below 5% — ranking gains not translating to traffic.",
    insightLabel: "Ranking-click disconnect",
    config: {
      version: 3,
      tier: "DIAGNOSTIC",
      severity: "low",
      sources: ["SEARCH_CONSOLE"],
      periods: [30, 90],
      conditions: [
        { metric: "averagePosition", operator: "<", value: 10, baseline: "previous_period" },
        { metric: "organic_clicks", operator: "≈", value: 5, baseline: "previous_period" },
      ],
    },
  },
];
