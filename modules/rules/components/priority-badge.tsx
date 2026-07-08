import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Priority } from "@/lib/generated/prisma/enums";

const PRIORITY_META: Record<Priority, { label: string; className: string }> = {
  HIGH: {
    label: "High",
    className: "border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-400",
  },
  MEDIUM: {
    label: "Medium",
    className: "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },
  LOW: {
    label: "Low",
    className: "border-border bg-muted text-muted-foreground",
  },
};

/** Color-coded priority indicator. The label always ships with the color so meaning never rests on color alone. */
export function PriorityBadge({ priority }: { priority: Priority }) {
  const meta = PRIORITY_META[priority];
  return (
    <Badge variant="outline" className={cn("font-medium", meta.className)}>
      {meta.label}
    </Badge>
  );
}
