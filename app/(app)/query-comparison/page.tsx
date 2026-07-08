import { GitCompare } from "lucide-react";
import { PlaceholderPage } from "@/components/placeholder-page";

export default function QueryComparisonPage() {
  return (
    <PlaceholderPage
      icon={GitCompare}
      title="Query Comparison"
      description="See how your paid Google Ads search terms relate to the organic queries you already rank for in Search Console — and where the opportunities are."
      comingSoon={[
        "Matching logic: exact, normalized, punctuation-insensitive, and partial matches",
        "Categories like paid only, organic only, both, and SEO opportunity",
        "Side-by-side metrics: cost, conversions, CPC, clicks, impressions, CTR, and average position",
        "Recommended actions and priority for each matched pair",
      ]}
    />
  );
}
