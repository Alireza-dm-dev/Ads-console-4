"use client";

import { useState, useTransition } from "react";
import { Pencil, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { RuleStatusToggle } from "./rule-status-toggle";
import { RuleForm } from "./rule-form";
import {
  isRuleConfigV3,
  METRIC_LABELS,
  OPERATOR_LABELS,
  SOURCE_LABELS,
  TIER_LABELS,
  SEVERITY_LABELS,
  type Rule,
  type RuleInput,
  type RuleConfigV3,
  type RuleTier,
  type RuleSeverity,
} from "@/modules/rules/types";

const GLASS_PANEL =
  "rounded-2xl border border-border/60 bg-card/60 shadow-sm backdrop-blur-xl supports-backdrop-filter:bg-card/40";

const GLASS_ROW =
  "rounded-xl border border-border/50 bg-background/40 backdrop-blur-md transition-colors hover:border-border hover:bg-background/60";

const TIER_STYLES: Record<RuleTier, string> = {
  CRITICAL: "border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-400",
  GROWTH: "border-blue-500/25 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  DIAGNOSTIC: "border-border bg-muted text-muted-foreground",
};

const SEVERITY_STYLES: Record<RuleSeverity, string> = {
  critical: "border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-400",
  high: "border-orange-500/25 bg-orange-500/10 text-orange-600 dark:text-orange-400",
  medium: "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  low: "border-border bg-muted text-muted-foreground",
};

interface RulesTableProps {
  rules: Rule[];
  onCreate: (input: RuleInput) => Promise<void>;
  onUpdate: (id: string, input: RuleInput) => Promise<void>;
  onToggleActive: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

type SheetState = { mode: "create" } | { mode: "edit"; rule: Rule } | null;

export function RulesTable({ rules, onCreate, onUpdate, onToggleActive, onDelete }: RulesTableProps) {
  const [sheetState, setSheetState] = useState<SheetState>(null);
  const [pendingDelete, setPendingDelete] = useState<Rule | null>(null);
  const [isDeleting, startDeleteTransition] = useTransition();

  const isSheetOpen = sheetState !== null;

  function closeSheet() {
    setSheetState(null);
  }

  async function handleSubmit(input: RuleInput) {
    if (sheetState?.mode === "edit") {
      await onUpdate(sheetState.rule.id, input);
    } else {
      await onCreate(input);
    }
    closeSheet();
  }

  function confirmDelete() {
    if (!pendingDelete) return;
    const rule = pendingDelete;
    startDeleteTransition(async () => {
      await onDelete(rule.id);
      setPendingDelete(null);
    });
  }

  return (
    <div className={cn(GLASS_PANEL, "flex flex-col gap-4 p-4 sm:p-6")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Your rules</h2>
          <p className="text-sm text-muted-foreground">
            {rules.length === 0
              ? "No rules yet — create one to start flagging what matters."
              : `${rules.length} rule${rules.length === 1 ? "" : "s"} with quantified thresholds.`}
          </p>
        </div>
        <Button onClick={() => setSheetState({ mode: "create" })}>
          <Plus className="size-4" />
          New rule
        </Button>
      </div>

      {rules.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border/70 bg-background/30 px-6 py-12 text-center">
          <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
            <SlidersHorizontal className="size-5" />
          </span>
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium text-foreground">No rules yet</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              Rules compare current-vs-previous period metrics and trigger only when explicit numeric thresholds are crossed.
            </p>
          </div>
          <Button variant="outline" onClick={() => setSheetState({ mode: "create" })}>
            <Plus className="size-4" />
            Create your first rule
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {rules.map((rule) => {
            const cfg = isRuleConfigV3(rule.config) ? (rule.config as RuleConfigV3) : null;
            return (
              <li key={rule.id} className={cn(GLASS_ROW, "flex flex-col gap-3 p-4")}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-foreground">{rule.name}</h3>
                      {cfg && (
                        <>
                          <Badge variant="outline" className={cn("font-medium", TIER_STYLES[cfg.tier])}>
                            {TIER_LABELS[cfg.tier]}
                          </Badge>
                          <Badge variant="outline" className={cn("font-medium", SEVERITY_STYLES[cfg.severity])}>
                            {SEVERITY_LABELS[cfg.severity]}
                          </Badge>
                        </>
                      )}
                    </div>
                    {rule.description && (
                      <p className="max-w-2xl text-sm text-muted-foreground">{rule.description}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <RuleStatusToggle rule={rule} onToggle={onToggleActive} />
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Edit "${rule.name}"`}
                      onClick={() => setSheetState({ mode: "edit", rule })}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Delete "${rule.name}"`}
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => setPendingDelete(rule)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>

                {cfg && (
                  <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-xs font-medium tracking-wide text-muted-foreground">Sources</dt>
                      <dd className="text-foreground">
                        {cfg.sources.map((s) => SOURCE_LABELS[s]).join(", ")}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-xs font-medium tracking-wide text-muted-foreground">Periods</dt>
                      <dd className="text-foreground">
                        {cfg.periods.map((p) => `${p}d`).join(", ")}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5 sm:col-span-2">
                      <dt className="text-xs font-medium tracking-wide text-muted-foreground">
                        Conditions ({cfg.conditions.length})
                      </dt>
                      <dd className="flex flex-col gap-0.5 text-foreground">
                        {cfg.conditions.map((c, i) => (
                          <span key={i} className="text-xs">
                            {METRIC_LABELS[c.metric] ?? c.metric}{" "}
                            {OPERATOR_LABELS[c.operator]}{" "}
                            <span className="font-medium">{c.value}%</span>
                          </span>
                        ))}
                      </dd>
                    </div>
                  </dl>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Sheet
        open={isSheetOpen}
        onOpenChange={(open) => {
          if (!open) closeSheet();
        }}
      >
        <SheetContent className="flex flex-col">
          <SheetHeader>
            <SheetTitle>{sheetState?.mode === "edit" ? "Edit rule" : "New rule"}</SheetTitle>
            <SheetDescription>
              {sheetState?.mode === "edit"
                ? "Adjust the conditions, thresholds, or labels — changes apply the next time this rule is evaluated."
                : "Select sources and metrics, set explicit numeric thresholds, and label the insight it produces."}
            </SheetDescription>
          </SheetHeader>
          {isSheetOpen && (
            <RuleForm
              key={sheetState?.mode === "edit" ? sheetState.rule.id : "create"}
              rule={sheetState?.mode === "edit" ? sheetState.rule : null}
              submitLabel={sheetState?.mode === "edit" ? "Save changes" : "Create rule"}
              onSubmit={handleSubmit}
              onCancel={closeSheet}
            />
          )}
        </SheetContent>
      </Sheet>

      <Sheet
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setPendingDelete(null);
        }}
      >
        <SheetContent side="bottom" className="mx-auto max-w-md rounded-t-2xl border-x border-t">
          <SheetHeader>
            <SheetTitle>Delete this rule?</SheetTitle>
            <SheetDescription>
              {pendingDelete && (
                <>
                  <span className="font-medium text-foreground">{pendingDelete.name}</span> will stop being evaluated
                  and can&apos;t be recovered.
                </>
              )}
            </SheetDescription>
          </SheetHeader>
          <div className="flex items-center justify-end gap-2 px-4 pb-4">
            <Button variant="ghost" onClick={() => setPendingDelete(null)} disabled={isDeleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={isDeleting}>
              {isDeleting ? "Deleting…" : "Delete rule"}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
