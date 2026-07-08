import type { LucideIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface PlaceholderPageProps {
  icon: LucideIcon;
  title: string;
  description: string;
  /** Short bullet list describing what will eventually live on this page. */
  comingSoon: string[];
}

/**
 * Shared shell for routes that don't have real functionality yet.
 *
 * Keeps every placeholder page visually consistent and makes it obvious,
 * both to the user and to whoever builds the real version, what each route
 * is destined to become.
 */
export function PlaceholderPage({ icon: Icon, title, description, comingSoon }: PlaceholderPageProps) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <div className="flex items-start gap-4">
        <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icon className="size-6" />
        </div>
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="max-w-2xl text-muted-foreground">{description}</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CardTitle>What will be built here</CardTitle>
            <Badge variant="secondary">Planned</Badge>
          </div>
          <CardDescription>
            This page is a placeholder from the project foundation stage. It will be replaced with
            real functionality in a later build step, following the project roadmap.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
            {comingSoon.map((item) => (
              <li key={item} className="flex gap-2">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary/60" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
