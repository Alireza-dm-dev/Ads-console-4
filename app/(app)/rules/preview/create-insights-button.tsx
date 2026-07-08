"use client";

import { useState, useTransition } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CreateInsightsFromTriggeredRulesResult } from "@/modules/insights/types";

interface CreateInsightsButtonProps {
  action: () => Promise<CreateInsightsFromTriggeredRulesResult>;
}

/** Temporary debug control: runs `createInsightsFromTriggeredRulesAction` and shows its summary inline. */
export function CreateInsightsButton({ action }: CreateInsightsButtonProps) {
  const [result, setResult] = useState<CreateInsightsFromTriggeredRulesResult | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleClick() {
    startTransition(async () => {
      const summary = await action();
      setResult(summary);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <Button onClick={handleClick} disabled={isPending} className="self-start">
        {isPending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
        Create insights from triggered rules
      </Button>
      {result && (
        <p className="text-sm text-muted-foreground">
          Created {result.createdCount}, skipped {result.skippedCount} (already existed) of {result.totalTriggered}{" "}
          triggered rule{result.totalTriggered === 1 ? "" : "s"}.
        </p>
      )}
    </div>
  );
}
