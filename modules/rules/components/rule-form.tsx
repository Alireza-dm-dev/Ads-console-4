"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  isRuleConfigV3,
  METRICS_BY_SOURCE,
  METRIC_LABELS,
  SOURCE_LABELS,
  TIER_LABELS,
  SEVERITY_LABELS,
  OPERATOR_LABELS,
  type ConditionBaseline,
  type ConditionOperator,
  type MetricType,
  type Rule,
  type RuleCondition,
  type RuleConfigV3,
  type RuleInput,
  type RulePeriod,
  type RuleSeverity,
  type RuleSource,
  type RuleTier,
} from "@/modules/rules/types";

const ALL_SOURCES: RuleSource[] = ["GOOGLE_ADS", "GA4", "SEARCH_CONSOLE"];
const ALL_PERIODS: RulePeriod[] = [7, 30, 90];
const ALL_TIERS: RuleTier[] = ["CRITICAL", "GROWTH", "DIAGNOSTIC"];
const ALL_SEVERITIES: RuleSeverity[] = ["low", "medium", "high", "critical"];
const ALL_OPERATORS: ConditionOperator[] = [">", "<", ">=", "<=", "≈"];
const ALL_BASELINES: ConditionBaseline[] = ["previous_period", "campaign_average"];

const BASELINE_LABELS: Record<ConditionBaseline, string> = {
  previous_period: "Previous period",
  campaign_average: "Campaign average",
};

const PERIOD_LABELS: Record<RulePeriod, string> = {
  7: "7 days",
  30: "30 days",
  90: "90 days",
};

const selectClassName =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm text-foreground outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

const textareaClassName =
  "min-h-16 w-full resize-y rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm text-foreground outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

function CheckboxGroup<T extends string | number>({
  label,
  options,
  selected,
  onChange,
  labels,
}: {
  label: string;
  options: T[];
  selected: T[];
  onChange: (selected: T[]) => void;
  labels: Record<string, string>;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => {
          const checked = selected.includes(opt);
          return (
            <label
              key={String(opt)}
              className={cn(
                "flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors",
                checked
                  ? "border-primary/50 bg-primary/10 text-foreground"
                  : "border-border/60 bg-background/40 text-muted-foreground hover:border-border",
              )}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() =>
                  onChange(checked ? selected.filter((s) => s !== opt) : [...selected, opt])
                }
                className="size-3.5 accent-primary"
              />
              {labels[String(opt)] ?? String(opt)}
            </label>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Condition draft state
// ---------------------------------------------------------------------------

interface ConditionDraft {
  metric: MetricType;
  operator: ConditionOperator;
  value: string;
  baseline: ConditionBaseline;
}

function blankCondition(sources: RuleSource[]): ConditionDraft {
  const available = sources.flatMap((s) => METRICS_BY_SOURCE[s]);
  return {
    metric: available[0] ?? ("clicks" as MetricType),
    operator: ">",
    value: "",
    baseline: "previous_period",
  };
}

function initFromRule(rule: Rule | null): {
  name: string;
  description: string;
  insightLabel: string;
  isActive: boolean;
  tier: RuleTier;
  severity: RuleSeverity;
  sources: RuleSource[];
  periods: RulePeriod[];
  conditions: ConditionDraft[];
} {
  if (!rule || !isRuleConfigV3(rule.config)) {
    return {
      name: "",
      description: "",
      insightLabel: "",
      isActive: true,
      tier: "GROWTH",
      severity: "medium",
      sources: ["GOOGLE_ADS"],
      periods: [30],
      conditions: [blankCondition(["GOOGLE_ADS"])],
    };
  }

  const cfg = rule.config;
  return {
    name: rule.name,
    description: rule.description ?? "",
    insightLabel: rule.insightLabel,
    isActive: rule.isActive,
    tier: cfg.tier,
    severity: cfg.severity,
    sources: cfg.sources,
    periods: cfg.periods,
    conditions: cfg.conditions.map((c) => ({
      metric: c.metric,
      operator: c.operator,
      value: String(c.value),
      baseline: c.baseline,
    })),
  };
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

interface RuleFormProps {
  rule?: Rule | null;
  submitLabel: string;
  onSubmit: (input: RuleInput) => Promise<void>;
  onCancel: () => void;
}

export function RuleForm({ rule, submitLabel, onSubmit, onCancel }: RuleFormProps) {
  const init = initFromRule(rule ?? null);

  const [name, setName] = useState(init.name);
  const [description, setDescription] = useState(init.description);
  const [insightLabel, setInsightLabel] = useState(init.insightLabel);
  const [isActive, setIsActive] = useState(init.isActive);
  const [tier, setTier] = useState<RuleTier>(init.tier);
  const [severity, setSeverity] = useState<RuleSeverity>(init.severity);
  const [sources, setSources] = useState<RuleSource[]>(init.sources);
  const [periods, setPeriods] = useState<RulePeriod[]>(init.periods);
  const [conditions, setConditions] = useState<ConditionDraft[]>(init.conditions);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const availableMetrics = Array.from(
    new Set(sources.flatMap((s) => METRICS_BY_SOURCE[s])),
  );

  function addCondition() {
    setConditions((prev) => [...prev, blankCondition(sources)]);
  }

  function removeCondition(i: number) {
    setConditions((prev) => prev.filter((_, j) => j !== i));
  }

  function updateCondition<K extends keyof ConditionDraft>(i: number, key: K, value: ConditionDraft[K]) {
    setConditions((prev) => prev.map((c, j) => (j === i ? { ...c, [key]: value } : c)));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedName = name.trim();
    const trimmedLabel = insightLabel.trim();

    if (!trimmedName || !trimmedLabel) {
      setError("Name and insight label are required.");
      return;
    }

    if (sources.length === 0) {
      setError("Select at least one data source.");
      return;
    }

    if (periods.length === 0) {
      setError("Select at least one period.");
      return;
    }

    if (conditions.length === 0) {
      setError("Add at least one condition.");
      return;
    }

    for (const c of conditions) {
      if (c.value.trim() === "" || Number.isNaN(Number(c.value))) {
        setError("All threshold values must be numbers.");
        return;
      }
    }

    setError(null);

    const config: RuleConfigV3 = {
      version: 3,
      tier,
      severity,
      sources,
      periods,
      conditions: conditions.map((c): RuleCondition => ({
        metric: c.metric,
        operator: c.operator,
        value: Number(c.value),
        baseline: c.baseline,
      })),
    };

    const input: RuleInput = {
      name: trimmedName,
      description: description.trim() || null,
      insightLabel: trimmedLabel,
      isActive,
      config,
    };

    startTransition(async () => {
      try {
        await onSubmit(input);
      } catch (submitError) {
        setError(submitError instanceof Error ? submitError.message : "Could not save this rule. Try again.");
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
      <Field label="Rule name" htmlFor="rule-name">
        <Input
          id="rule-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Paid spend up, conversions flat"
          required
        />
      </Field>

      <Field label="Description" htmlFor="rule-description">
        <textarea
          id="rule-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional — what this rule catches and why it matters"
          className={textareaClassName}
        />
      </Field>

      {/* Tier */}
      <Field label="Tier">
        <div className="flex gap-2">
          {ALL_TIERS.map((t) => (
            <label
              key={t}
              className={cn(
                "flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors",
                tier === t
                  ? "border-primary/50 bg-primary/10 text-foreground"
                  : "border-border/60 bg-background/40 text-muted-foreground hover:border-border",
              )}
            >
              <input
                type="radio"
                name="tier"
                value={t}
                checked={tier === t}
                onChange={() => setTier(t)}
                className="size-3.5 accent-primary"
              />
              {TIER_LABELS[t]}
            </label>
          ))}
        </div>
      </Field>

      {/* Sources */}
      <CheckboxGroup
        label="Data sources"
        options={ALL_SOURCES}
        selected={sources}
        onChange={setSources}
        labels={SOURCE_LABELS}
      />

      {/* Periods */}
      <CheckboxGroup
        label="Evaluation periods"
        options={ALL_PERIODS}
        selected={periods}
        onChange={setPeriods}
        labels={PERIOD_LABELS as unknown as Record<string, string>}
      />

      {/* Conditions */}
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-foreground">
          Conditions <span className="text-xs text-muted-foreground">(all must be true)</span>
        </span>

        {conditions.map((c, i) => (
          <div
            key={i}
            className="flex flex-col gap-2 rounded-lg border border-border/60 bg-muted/30 p-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Condition {i + 1}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove condition ${i + 1}`}
                disabled={conditions.length <= 1}
                className={cn(
                  "text-muted-foreground hover:text-destructive",
                  conditions.length <= 1 && "invisible",
                )}
                onClick={() => removeCondition(i)}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {/* Metric */}
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">Metric</span>
                <select
                  aria-label="Metric"
                  value={c.metric}
                  onChange={(e) => updateCondition(i, "metric", e.target.value as MetricType)}
                  className={selectClassName}
                >
                  {availableMetrics.map((m) => (
                    <option key={m} value={m}>
                      {METRIC_LABELS[m]}
                    </option>
                  ))}
                  {!availableMetrics.includes(c.metric) && (
                    <option value={c.metric}>{METRIC_LABELS[c.metric] ?? c.metric}</option>
                  )}
                </select>
              </div>

              {/* Operator */}
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">Operator</span>
                <select
                  aria-label="Operator"
                  value={c.operator}
                  onChange={(e) => updateCondition(i, "operator", e.target.value as ConditionOperator)}
                  className={selectClassName}
                >
                  {ALL_OPERATORS.map((op) => (
                    <option key={op} value={op}>
                      {OPERATOR_LABELS[op]}
                    </option>
                  ))}
                </select>
              </div>

              {/* Threshold % */}
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">Threshold (%)</span>
                <Input
                  aria-label="Threshold percentage"
                  type="number"
                  step="any"
                  inputMode="decimal"
                  value={c.value}
                  onChange={(e) => updateCondition(i, "value", e.target.value)}
                  placeholder="e.g. 5"
                />
              </div>

              {/* Baseline */}
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">Baseline</span>
                <select
                  aria-label="Baseline"
                  value={c.baseline}
                  onChange={(e) => updateCondition(i, "baseline", e.target.value as ConditionBaseline)}
                  className={selectClassName}
                >
                  {ALL_BASELINES.map((b) => (
                    <option key={b} value={b}>
                      {BASELINE_LABELS[b]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Condition preview */}
            <p className="rounded-md bg-muted/50 px-2 py-1 text-xs text-muted-foreground">
              {METRIC_LABELS[c.metric] ?? c.metric}{" "}
              {OPERATOR_LABELS[c.operator]}{" "}
              <span className="font-medium text-foreground">{c.value || "…"}%</span>{" "}
              vs {BASELINE_LABELS[c.baseline].toLowerCase()}
            </p>
          </div>
        ))}

        <Button type="button" variant="outline" size="sm" className="self-start" onClick={addCondition}>
          <Plus className="size-4" />
          Add condition
        </Button>
      </div>

      {/* Severity */}
      <Field label="Severity">
        <div className="flex gap-2">
          {ALL_SEVERITIES.map((s) => (
            <label
              key={s}
              className={cn(
                "flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors",
                severity === s
                  ? "border-primary/50 bg-primary/10 text-foreground"
                  : "border-border/60 bg-background/40 text-muted-foreground hover:border-border",
              )}
            >
              <input
                type="radio"
                name="severity"
                value={s}
                checked={severity === s}
                onChange={() => setSeverity(s)}
                className="size-3.5 accent-primary"
              />
              {SEVERITY_LABELS[s]}
            </label>
          ))}
        </div>
      </Field>

      <Field label="Insight label" htmlFor="rule-insight-label">
        <Input
          id="rule-insight-label"
          value={insightLabel}
          onChange={(e) => setInsightLabel(e.target.value)}
          placeholder="e.g. Wasted spend risk"
          required
        />
      </Field>

      <label className="flex items-start gap-2.5 text-sm">
        <input
          type="checkbox"
          checked={isActive}
          onChange={(e) => setIsActive(e.target.checked)}
          className="mt-0.5 size-4 rounded border-input accent-primary"
        />
        <span>
          <span className="font-medium text-foreground">Rule is active</span>{" "}
          <span className="text-muted-foreground">— inactive rules are kept but never evaluated.</span>
        </span>
      </label>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <div className={cn("mt-auto flex items-center justify-end gap-2 border-t border-border/60 pt-4")}>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
