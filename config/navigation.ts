/**
 * Primary app navigation — grouped for the sidebar.
 *
 * Single source of truth: add a route here and it appears in navigation
 * automatically. Icons come from lucide-react.
 */
import {
  Activity,
  LayoutDashboard,
  MessageSquare,
  Plug,
  SlidersHorizontal,
  Lightbulb,
  FileText,
  GitCompare,
  Settings,
  Rocket,
  Target,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  title: string;
  href: string;
  description: string;
  icon: LucideIcon;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const navGroups: NavGroup[] = [
  {
    label: "Analyze",
    items: [
      {
        title: "Dashboard",
        href: "/dashboard",
        description: "Your daily marketing overview",
        icon: LayoutDashboard,
      },
      {
        title: "Performance",
        href: "/performance",
        description: "Traffic, campaign, landing page, and channel performance",
        icon: Activity,
      },
      {
        title: "Insights",
        href: "/insights",
        description: "AI-explained findings from your data and rules",
        icon: Lightbulb,
      },
      {
        title: "Chatbot",
        href: "/chatbot",
        description: "Ask questions about your brand analytics",
        icon: MessageSquare,
      },
      {
        title: "Reports",
        href: "/reports",
        description: "Daily and weekly performance summaries",
        icon: FileText,
      },
      {
        title: "Query Comparison",
        href: "/query-comparison",
        description: "Paid search terms vs. organic search queries",
        icon: GitCompare,
      },
      {
        title: "Campaign Optimizer",
        href: "/campaign-optimizer",
        description: "Negative keywords, keyword opportunities, and keyword actions",
        icon: Target,
      },
    ],
  },
  {
    label: "Configure",
    items: [
      {
        title: "Rules",
        href: "/rules",
        description: "Editable logic that flags what matters",
        icon: SlidersHorizontal,
      },
      {
        title: "Connect Google",
        href: "/connect-google",
        description: "Link Google Ads, GA4, and Search Console",
        icon: Plug,
      },
      {
        title: "Onboarding",
        href: "/onboarding",
        description: "Get started with your marketing analytics",
        icon: Rocket,
      },
      {
        title: "Settings",
        href: "/settings",
        description: "Connections, preferences, and account details",
        icon: Settings,
      },
    ],
  },
];

export const navItems: NavItem[] = navGroups.flatMap((g) => g.items);
