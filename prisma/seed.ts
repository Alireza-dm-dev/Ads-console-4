/**
 * Local development seed data.
 *
 * Creates exactly enough rows to render the dashboard, rules list, and
 * widget catalog against real database content instead of hardcoded
 * placeholders — without needing any real Google credentials. Everything
 * hangs off one demo Brand (the unit each Integration, Dashboard, and Rule
 * is now scoped to — see `brandId` on those models). Every Integration here
 * is seeded as NOT_CONNECTED with null token fields; the OAuth flow (built
 * in a later stage) is what fills those in.
 *
 * Run with `npm run db:seed` (also wired up as the Prisma `migrate`/`db
 * seed` hook via prisma.config.ts, so `prisma migrate dev` runs it too).
 */
import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../lib/generated/prisma/client";
import type {
  ComparisonOperator,
  DateRangePreset,
  Prisma,
  Priority,
  RuleDataSourceType,
} from "../lib/generated/prisma/client";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error(
    "DATABASE_URL is not set. Copy .env.example to .env and configure it before seeding.",
  );
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

const DEMO_USER_EMAIL = "demo@secondmind.local";
const DEMO_BRAND_NAME = "Demo Brand";
const DEMO_BRAND_SLUG = "demo-brand";

async function seedUser() {
  return prisma.user.upsert({
    where: { email: DEMO_USER_EMAIL },
    update: {},
    create: {
      email: DEMO_USER_EMAIL,
      name: "Demo Marketer",
    },
  });
}

/** Every other seeded row (integrations, dashboard, rules) hangs off this one default brand. */
async function seedBrand(userId: string) {
  return prisma.brand.upsert({
    where: { userId_slug: { userId, slug: DEMO_BRAND_SLUG } },
    update: {},
    create: {
      userId,
      name: DEMO_BRAND_NAME,
      slug: DEMO_BRAND_SLUG,
      industry: "Marketing services",
      timezone: "UTC",
      status: "ACTIVE",
    },
  });
}

async function seedIntegrations(userId: string, brandId: string) {
  const integrations = [
    { platform: "GOOGLE_ADS" as const, label: "Google Ads" },
    { platform: "GOOGLE_ANALYTICS_4" as const, label: "Google Analytics 4" },
    { platform: "GOOGLE_SEARCH_CONSOLE" as const, label: "Google Search Console" },
  ];

  for (const integration of integrations) {
    await prisma.integration.upsert({
      where: { brandId_platform: { brandId, platform: integration.platform } },
      update: {},
      create: {
        userId,
        brandId,
        platform: integration.platform,
        label: integration.label,
        status: "NOT_CONNECTED",
        scopes: [],
      },
    });
  }
}

const WIDGETS = [
  {
    title: "Spend",
    widgetType: "METRIC_CARD" as const,
    order: 0,
    config: { metric: "cost", platform: "GOOGLE_ADS", format: "currency" },
  },
  {
    title: "Conversions",
    widgetType: "METRIC_CARD" as const,
    order: 1,
    config: { metric: "conversions", platform: "GOOGLE_ADS", format: "number" },
  },
  {
    title: "Cost per conversion",
    widgetType: "METRIC_CARD" as const,
    order: 2,
    config: { metric: "cpa", platform: "GOOGLE_ADS", format: "currency" },
  },
  {
    title: "CTR",
    widgetType: "METRIC_CARD" as const,
    order: 3,
    config: { metric: "ctr", platform: "GOOGLE_ADS", format: "percentage" },
  },
  {
    title: "Organic clicks",
    widgetType: "METRIC_CARD" as const,
    order: 4,
    config: { metric: "clicks", platform: "GOOGLE_SEARCH_CONSOLE", format: "number" },
  },
  {
    title: "Organic impressions",
    widgetType: "METRIC_CARD" as const,
    order: 5,
    config: { metric: "impressions", platform: "GOOGLE_SEARCH_CONSOLE", format: "number" },
  },
  {
    title: "GA4 users",
    widgetType: "METRIC_CARD" as const,
    order: 6,
    config: { metric: "users", platform: "GOOGLE_ANALYTICS_4", format: "number" },
  },
  {
    title: "Sessions",
    widgetType: "METRIC_CARD" as const,
    order: 7,
    config: { metric: "sessions", platform: "GOOGLE_ANALYTICS_4", format: "number" },
  },
  {
    title: "AI insight cards",
    widgetType: "INSIGHT_LIST" as const,
    order: 8,
    config: { source: "insights", limit: 5 },
  },
  {
    title: "Query comparison preview",
    widgetType: "QUERY_COMPARISON_PREVIEW" as const,
    order: 9,
    config: { limit: 5 },
  },
];

async function seedDashboard(userId: string, brandId: string) {
  const dashboard = await prisma.dashboard.upsert({
    where: { brandId_name: { brandId, name: "Main Marketing Overview" } },
    update: {},
    create: {
      userId,
      brandId,
      name: "Main Marketing Overview",
      description: "First-glance view of paid, organic, and AI-surfaced marketing performance.",
      isDefault: true,
    },
  });

  for (const widget of WIDGETS) {
    await prisma.dashboardWidget.upsert({
      where: { dashboardId_title: { dashboardId: dashboard.id, title: widget.title } },
      update: {},
      create: {
        dashboardId: dashboard.id,
        widgetType: widget.widgetType,
        title: widget.title,
        order: widget.order,
        config: widget.config,
      },
    });
  }

  return dashboard;
}

interface SeedRule {
  name: string;
  description: string;
  dataSourceType: RuleDataSourceType;
  metric: string;
  comparisonOperator: ComparisonOperator;
  thresholdValue: number;
  /** Defaults to the schema's `LAST_28_DAYS` when omitted. */
  dateRangePreset?: DateRangePreset;
  insightLabel: string;
  priority: Priority;
  config: Prisma.InputJsonValue;
}

const RULES: SeedRule[] = [
  {
    name: "High spend, no conversions",
    description: "Flags search terms that are burning budget without producing any conversions.",
    dataSourceType: "GOOGLE_ADS_SEARCH_TERMS" as const,
    metric: "cost",
    comparisonOperator: "GREATER_THAN" as const,
    thresholdValue: 50,
    insightLabel: "Wasted spend risk",
    priority: "HIGH" as const,
    config: {
      conditions: [
        { metric: "cost", operator: "GREATER_THAN", value: 50 },
        { metric: "conversions", operator: "EQUAL", value: 0 },
      ],
    },
  },
  {
    name: "Low CTR on a high-impression query",
    description: "Flags organic queries that get seen often but rarely clicked — usually a title/snippet problem.",
    dataSourceType: "SEARCH_CONSOLE_QUERIES" as const,
    metric: "ctr",
    comparisonOperator: "LESS_THAN" as const,
    thresholdValue: 0.02,
    insightLabel: "Low CTR opportunity",
    priority: "MEDIUM" as const,
    config: {
      conditions: [
        { metric: "ctr", operator: "LESS_THAN", value: 0.02 },
        { metric: "impressions", operator: "GREATER_THAN", value: 1000 },
      ],
    },
  },
  {
    name: "Organic opportunity from a paid search term",
    description: "Flags Google Ads search terms that convert well but have no matching organic Search Console query yet.",
    dataSourceType: "GOOGLE_ADS_SEARCH_TERMS" as const,
    metric: "conversions",
    comparisonOperator: "GREATER_THAN" as const,
    thresholdValue: 0,
    insightLabel: "Create organic content for this term",
    priority: "MEDIUM" as const,
    config: {
      conditions: [
        { metric: "conversions", operator: "GREATER_THAN", value: 0 },
        { metric: "gscQuery", operator: "EQUAL", value: null },
      ],
    },
  },
  {
    name: "Paid keyword with SEO opportunity",
    description: "Flags Search Console queries ranking on page 1-2 (positions 4-15) where the matching Ads search term also has a high CPC — a strong case for investing in SEO instead of paid.",
    dataSourceType: "SEARCH_CONSOLE_QUERIES" as const,
    metric: "averagePosition",
    comparisonOperator: "LESS_THAN_OR_EQUAL" as const,
    thresholdValue: 15,
    insightLabel: "SEO priority keyword",
    priority: "MEDIUM" as const,
    config: {
      conditions: [
        { metric: "averagePosition", operator: "GREATER_THAN_OR_EQUAL", value: 4 },
        { metric: "averagePosition", operator: "LESS_THAN_OR_EQUAL", value: 15 },
        { metric: "adsCpc", operator: "GREATER_THAN", value: 2 },
      ],
    },
  },
  {
    name: "Landing page performance warning",
    description: "Flags GA4 landing pages that bring in real traffic but produce no conversions — usually a page-experience or offer problem.",
    dataSourceType: "GA4_LANDING_PAGES" as const,
    // V1 flat columns kept for backward compat — V2 conditionGroups are authoritative for the evaluator.
    metric: "conversions",
    comparisonOperator: "EQUAL" as const,
    thresholdValue: 0,
    insightLabel: "Landing page underperforming",
    priority: "MEDIUM" as const,
    config: {
      version: 2,
      conditionGroups: [
        {
          dataSourceType: "GA4_LANDING_PAGES",
          metrics: [
            { metric: "sessions", comparisonOperator: "GREATER_THAN", thresholdValue: 100 },
            { metric: "conversions", comparisonOperator: "EQUAL", thresholdValue: 0 },
          ],
        },
      ],
    },
  },
  {
    name: "Campaign performance drop",
    description: "Flags Google Ads campaigns with low conversions over the recent period — a signal that the campaign may need bid, audience, or creative attention.",
    dataSourceType: "GOOGLE_ADS_CAMPAIGNS" as const,
    // V1 flat columns kept for initial create — V2 conditionGroups are authoritative for the evaluator.
    metric: "conversions",
    comparisonOperator: "LESS_THAN" as const,
    thresholdValue: 5,
    insightLabel: "Campaign performance drop",
    priority: "HIGH" as const,
    config: {
      version: 2,
      conditionGroups: [
        {
          dataSourceType: "GOOGLE_ADS_CAMPAIGNS",
          metrics: [
            { metric: "conversions", comparisonOperator: "LESS_THAN", thresholdValue: 5 },
          ],
        },
      ],
    },
  },
  {
    name: "Search Console query has impressions (test)",
    description:
      "Temporary pipeline-verification rule: triggers for any Search Console query/page with impressions in the last 7 days. Used to confirm Search Console MetricSnapshot data flows through rule evaluation end-to-end on /rules/preview — not a real marketing insight.",
    dataSourceType: "SEARCH_CONSOLE_QUERIES" as const,
    metric: "impressions",
    comparisonOperator: "GREATER_THAN" as const,
    thresholdValue: 0,
    dateRangePreset: "LAST_7_DAYS" as const,
    insightLabel: "Search Console query has impressions",
    priority: "LOW" as const,
    config: {
      conditions: [{ metric: "impressions", operator: "GREATER_THAN", value: 0 }],
    },
  },
  {
    name: "GA4 landing page has sessions (test)",
    description:
      "Temporary pipeline-verification rule: triggers for any GA4 landing page with sessions in the last 7 days. Used to confirm GA4 MetricSnapshot data flows through rule evaluation end-to-end on /rules/preview — not a real marketing insight.",
    dataSourceType: "GA4_LANDING_PAGES" as const,
    metric: "sessions",
    comparisonOperator: "GREATER_THAN" as const,
    thresholdValue: 0,
    dateRangePreset: "LAST_7_DAYS" as const,
    insightLabel: "GA4 landing page has sessions",
    priority: "LOW" as const,
    config: {
      conditions: [{ metric: "sessions", operator: "GREATER_THAN", value: 0 }],
    },
  },
  {
    name: "Google Ads campaign has impressions (test)",
    description:
      "Temporary pipeline-verification rule: triggers for any Google Ads campaign with impressions in the last 7 days. Used to confirm Google Ads campaign MetricSnapshot data flows through rule evaluation end-to-end on /rules/preview — not a real marketing insight.",
    dataSourceType: "GOOGLE_ADS_CAMPAIGNS" as const,
    metric: "impressions",
    comparisonOperator: "GREATER_THAN" as const,
    thresholdValue: 0,
    dateRangePreset: "LAST_7_DAYS" as const,
    insightLabel: "Google Ads campaign has impressions",
    priority: "LOW" as const,
    config: {
      version: 2,
      conditionGroups: [
        {
          dataSourceType: "GOOGLE_ADS_CAMPAIGNS",
          metrics: [
            { metric: "impressions", comparisonOperator: "GREATER_THAN", thresholdValue: 0 },
          ],
        },
      ],
    },
  },
  {
    name: "Google Ads search term has cost (test)",
    description:
      "Temporary pipeline-verification rule: triggers for any Google Ads search term with any spend in the last 7 days. Used to confirm Google Ads search term MetricSnapshot data flows through rule evaluation end-to-end on /rules/preview — not a real marketing insight.",
    dataSourceType: "GOOGLE_ADS_SEARCH_TERMS" as const,
    metric: "cost",
    comparisonOperator: "GREATER_THAN" as const,
    thresholdValue: 0,
    dateRangePreset: "LAST_7_DAYS" as const,
    insightLabel: "Google Ads search term has spend",
    priority: "LOW" as const,
    config: {
      version: 2,
      conditionGroups: [
        {
          dataSourceType: "GOOGLE_ADS_SEARCH_TERMS",
          metrics: [
            { metric: "cost", comparisonOperator: "GREATER_THAN", thresholdValue: 0 },
          ],
        },
      ],
    },
  },
];

async function seedRules(userId: string, brandId: string) {
  for (const rule of RULES) {
    await prisma.rule.upsert({
      where: { brandId_name: { brandId, name: rule.name } },
      update: { config: rule.config },
      create: {
        userId,
        brandId,
        name: rule.name,
        description: rule.description,
        dataSourceType: rule.dataSourceType,
        metric: rule.metric,
        comparisonOperator: rule.comparisonOperator,
        thresholdValue: rule.thresholdValue,
        dateRangePreset: rule.dateRangePreset,
        insightLabel: rule.insightLabel,
        priority: rule.priority,
        config: rule.config,
      },
    });
  }
}

async function main() {
  const user = await seedUser();
  const brand = await seedBrand(user.id);
  await seedIntegrations(user.id, brand.id);
  await seedDashboard(user.id, brand.id);
  await seedRules(user.id, brand.id);

  console.log(`Seed complete for ${user.email} (${user.id}):`);
  console.log(`  - 1 brand ("${brand.name}", ${brand.id})`);
  console.log("  - 3 integrations (Google Ads, GA4, Search Console — all NOT_CONNECTED)");
  console.log("  - 1 dashboard (\"Main Marketing Overview\") with 10 widgets");
  console.log("  - 10 default rules (incl. 1 temporary Search Console, 1 temporary GA4, 1 temporary Google Ads campaign, and 1 temporary Google Ads search term pipeline-verification rule)");
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
