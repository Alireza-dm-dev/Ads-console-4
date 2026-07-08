import { Compass } from "lucide-react";
import { PlaceholderPage } from "@/components/placeholder-page";

export default function OnboardingPage() {
  return (
    <PlaceholderPage
      icon={Compass}
      title="Onboarding"
      description="A short guided setup that gets a new user from sign-in to a working dashboard with as little friction as possible."
      comingSoon={[
        "Step-by-step walkthrough: connect Google, pick accounts, choose first widgets",
        "Plain-language explanations of what each connection is used for",
        "Sensible defaults so the dashboard isn't empty on day one",
        "A clear finish state that hands off to the main Dashboard",
      ]}
    />
  );
}
