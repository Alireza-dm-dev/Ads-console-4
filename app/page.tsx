import Link from "next/link";
import { ArrowRight, GitCompare, Lightbulb, LayoutDashboard, SlidersHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const highlights = [
  {
    icon: LayoutDashboard,
    title: "Customizable dashboard",
    description: "Widget-based cards you can show, hide, reorder, and adjust — built for how you work, not a fixed layout.",
  },
  {
    icon: SlidersHorizontal,
    title: "Editable insight rules",
    description: "Define your own thresholds for what counts as 'wasted spend' or 'an opportunity' — no coding required.",
  },
  {
    icon: GitCompare,
    title: "Query comparison",
    description: "See where your paid Google Ads search terms and organic Search Console queries overlap — and where they don't.",
  },
  {
    icon: Lightbulb,
    title: "AI-explained insights",
    description: "Once your data and rules surface a pattern, AI explains it in plain language — it explains, it doesn't decide.",
  },
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-12 px-6 py-20 sm:py-28">
        <div className="flex flex-col gap-4">
          <span className="text-sm font-medium uppercase tracking-wide text-primary">
            Digital Marketing Second Mind — MVP
          </span>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
            One place to understand how your marketing is actually performing.
          </h1>
          <p className="max-w-2xl text-lg text-muted-foreground">
            This app connects to <strong>Google Ads</strong>, <strong>Google Analytics 4</strong>, and{" "}
            <strong>Google Search Console</strong>, then turns that daily data into a customizable
            dashboard, editable insight rules, and clear, AI-explained takeaways — so you can spend
            less time pulling reports and more time deciding what to do next.
          </p>
          <div>
            <Button size="lg" nativeButton={false} render={<Link href="/dashboard" />}>
              Go to dashboard
              <ArrowRight />
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <h2 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
            What the first version includes
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {highlights.map((item) => (
              <Card key={item.title}>
                <CardHeader>
                  <div className="flex items-center gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <item.icon className="size-4.5" />
                    </div>
                    <CardTitle className="text-base">{item.title}</CardTitle>
                  </div>
                </CardHeader>
                <CardContent>
                  <CardDescription>{item.description}</CardDescription>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>

        <p className="text-sm text-muted-foreground">
          Foundation stage: the structure, navigation, and pages you see now are placeholders. Real
          data connections, rules, and AI analysis are built in the stages that follow, one at a
          time, per the project roadmap.
        </p>
      </main>
    </div>
  );
}
