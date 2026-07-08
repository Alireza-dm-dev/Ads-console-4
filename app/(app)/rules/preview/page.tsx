import type { ReactNode } from "react";
import { AlertTriangle, FlaskConical } from "lucide-react";
import { evaluateRulesPreviewAction } from "@/modules/rules/evaluation";
import type { RuleResult, RuleSeverity, RuleTier } from "@/modules/rules/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { METRIC_LABELS, SOURCE_LABELS, TIER_LABELS, SEVERITY_LABELS } from "@/modules/rules/types";
import { createInsightsFromTriggeredRulesAction } from "@/modules/insights/actions";
import { CreateInsightsButton } from "./create-insights-button";

const TIER_BADGE_VARIANT: Record<RuleTier, "destructive" | "secondary" | "outline"> = {
  CRITICAL: "destructive",
  GROWTH: "secondary",
  DIAGNOSTIC: "outline",
};

const SEVERITY_BADGE_STYLES: Record<RuleSeverity, string> = {
  critical: "border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-400",
  high: "border-orange-500/25 bg-orange-500/10 text-orange-600 dark:text-orange-400",
  medium: "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  low: "border-border bg-muted text-muted-foreground",
};

export default async function RulesPreviewPage() {
  const results = await evaluateRulesPreviewAction();
  const triggered = results.filter((r) => r.triggered);

  async function createInsightsAction() {
    "use server";
    return createInsightsFromTriggeredRulesAction();
  }

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <div className="flex items-start gap-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-card/60 text-primary backdrop-blur-xl">
          <FlaskConical className="size-6" />
        </span>
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Rules Evaluation Preview</h1>
          <p className="max-w-2xl text-muted-foreground">
            Evaluates active rules by comparing current-vs-previous period metrics. Only rules whose
            explicit numeric thresholds are met appear below.
          </p>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-400">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        <p>
          Viewing this page is read-only. The button below writes <code>Insight</code> rows from the triggered
          results shown here — for manual pipeline verification only.
        </p>
      </div>

      <CreateInsightsButton action={createInsightsAction} />

      <p className="text-sm text-muted-foreground">
        {results.length} evaluation{results.length !== 1 ? "s" : ""} ran,{" "}
        <span className="font-medium text-foreground">{triggered.length} triggered</span>.
      </p>

      {triggered.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border/70 bg-background/30 px-6 py-12 text-center">
          <p className="text-sm text-muted-foreground">
            No rules triggered — all metric changes are within their thresholds.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {triggered.map((result, index) => (
            <RuleResultCard key={`${result.ruleId}-${result.period}-${index}`} result={result} />
          ))}
        </div>
      )}
    </div>
  );
}

function RuleResultCard({ result }: { result: RuleResult }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {result.insightLabel || result.ruleName}
          <Badge variant={TIER_BADGE_VARIANT[result.tier]}>{TIER_LABELS[result.tier]}</Badge>
          <Badge variant="outline" className={SEVERITY_BADGE_STYLES[result.severity]}>
            {SEVERITY_LABELS[result.severity]}
          </Badge>
          <Badge variant="outline">{result.period}d</Badge>
        </CardTitle>
        <CardDescription>{result.explanation}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
          <Field label="Rule">{result.ruleName}</Field>
          <Field label="Sources">{result.sources.map((s) => SOURCE_LABELS[s]).join(", ")}</Field>
          <Field label="Recommendation">{result.recommendation}</Field>
        </dl>

        {result.metricsUsed.length > 0 && (
          <div className="rounded-lg border border-border/50 bg-background/40 p-3">
            <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground">Metric details</p>
            <div className="flex flex-col gap-1.5">
              {result.metricsUsed.map((m, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-4 rounded-md bg-muted/30 px-2 py-1 text-xs"
                >
                  <span className="font-medium text-foreground">
                    {METRIC_LABELS[m.metric] ?? m.metric}
                  </span>
                  <span className="text-muted-foreground">
                    {m.previousValue.toFixed(1)} → {m.currentValue.toFixed(1)}{" "}
                    <span className={m.percentChange > 0 ? "text-green-600" : m.percentChange < 0 ? "text-red-600" : ""}>
                      ({m.percentChange > 0 ? "+" : ""}{m.percentChange.toFixed(1)}%)
                    </span>
                    {" "}
                    <span className={m.passed ? "font-semibold text-red-600" : "text-muted-foreground"}>
                      {m.passed ? "TRIGGERED" : "ok"}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs font-medium tracking-wide text-muted-foreground">{label}</dt>
      <dd className="text-foreground">{children}</dd>
    </div>
  );
}
