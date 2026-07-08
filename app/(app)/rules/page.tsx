import { Eye, SlidersHorizontal } from "lucide-react";
import { revalidatePath } from "next/cache";
import { Button } from "@/components/ui/button";
import { RulesTable } from "@/modules/rules/components/rules-table";
import { createRule, deleteRule, getRules, toggleRuleActive, updateRule } from "@/modules/rules";
import type { RuleInput } from "@/modules/rules";

export default async function RulesPage() {
  const rules = await getRules();

  async function createRuleAction(input: RuleInput) {
    "use server";
    await createRule(input);
    revalidatePath("/rules");
  }

  async function updateRuleAction(id: string, input: RuleInput) {
    "use server";
    await updateRule(id, input);
    revalidatePath("/rules");
  }

  async function toggleRuleActiveAction(id: string) {
    "use server";
    await toggleRuleActive(id);
    revalidatePath("/rules");
  }

  async function deleteRuleAction(id: string) {
    "use server";
    await deleteRule(id);
    revalidatePath("/rules");
  }

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-card/60 text-primary backdrop-blur-xl">
            <SlidersHorizontal className="size-6" />
          </span>
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Rules</h1>
            <p className="max-w-2xl text-muted-foreground">
              Multi-source rule engine with quantified thresholds. Each rule compares current-vs-previous
              period metrics from GA4, Google Ads, and Search Console — triggering only when explicit
              numeric conditions are met.
            </p>
          </div>
        </div>
        <Button
          render={<a href="/rules/preview" />}
          nativeButton={false}
          variant="outline"
          size="sm"
          className="shrink-0"
        >
          <Eye />
          Preview triggered rules
        </Button>
      </div>

      <RulesTable
        rules={rules}
        onCreate={createRuleAction}
        onUpdate={updateRuleAction}
        onToggleActive={toggleRuleActiveAction}
        onDelete={deleteRuleAction}
      />
    </div>
  );
}
