import { ALL_METRICS, type RuleConfigV3, type RuleInput } from "./types";

export interface RuleValidationError {
  field: string;
  message: string;
}

export interface RuleValidationResult {
  isValid: boolean;
  errors: RuleValidationError[];
}

const VALID_TIERS = ["CRITICAL", "GROWTH", "DIAGNOSTIC"];
const VALID_SEVERITIES = ["low", "medium", "high", "critical"];
const VALID_SOURCES = ["GA4", "GOOGLE_ADS", "SEARCH_CONSOLE"];
const VALID_PERIODS = [7, 30, 90];
const VALID_OPERATORS = [">", "<", ">=", "<=", "≈"];
const VALID_BASELINES = ["previous_period", "campaign_average"];
const VALID_METRICS = ALL_METRICS as readonly string[];

function validateV3Config(config: RuleConfigV3, errors: RuleValidationError[]): void {
  if (!VALID_TIERS.includes(config.tier)) {
    errors.push({ field: "config.tier", message: `Unknown tier "${config.tier}".` });
  }

  if (!VALID_SEVERITIES.includes(config.severity)) {
    errors.push({ field: "config.severity", message: `Unknown severity "${config.severity}".` });
  }

  if (!Array.isArray(config.sources) || config.sources.length === 0) {
    errors.push({ field: "config.sources", message: "At least one data source is required." });
  } else {
    for (const source of config.sources) {
      if (!VALID_SOURCES.includes(source)) {
        errors.push({ field: "config.sources", message: `Unknown source "${source}".` });
      }
    }
  }

  if (!Array.isArray(config.periods) || config.periods.length === 0) {
    errors.push({ field: "config.periods", message: "At least one period is required." });
  } else {
    for (const period of config.periods) {
      if (!VALID_PERIODS.includes(period)) {
        errors.push({ field: "config.periods", message: `Invalid period "${period}". Must be 7, 30, or 90.` });
      }
    }
  }

  if (!Array.isArray(config.conditions) || config.conditions.length === 0) {
    errors.push({ field: "config.conditions", message: "At least one condition is required." });
  } else {
    config.conditions.forEach((condition, i) => {
      if (!VALID_METRICS.includes(condition.metric)) {
        errors.push({
          field: `config.conditions[${i}].metric`,
          message: `Unknown metric "${condition.metric}".`,
        });
      }

      if (!VALID_OPERATORS.includes(condition.operator)) {
        errors.push({
          field: `config.conditions[${i}].operator`,
          message: `Unknown operator "${condition.operator}".`,
        });
      }

      if (typeof condition.value !== "number" || !Number.isFinite(condition.value)) {
        errors.push({
          field: `config.conditions[${i}].value`,
          message: `Threshold must be a finite number.`,
        });
      }

      if (!VALID_BASELINES.includes(condition.baseline)) {
        errors.push({
          field: `config.conditions[${i}].baseline`,
          message: `Unknown baseline "${condition.baseline}".`,
        });
      }
    });
  }
}

export function validateRuleInput(input: Partial<RuleInput>): RuleValidationResult {
  const errors: RuleValidationError[] = [];

  if (!input.name || typeof input.name !== "string" || input.name.trim().length === 0) {
    errors.push({ field: "name", message: "Name is required." });
  }

  if (!input.insightLabel || typeof input.insightLabel !== "string" || input.insightLabel.trim().length === 0) {
    errors.push({ field: "insightLabel", message: "Insight label is required." });
  }

  if (!input.config || typeof input.config !== "object") {
    errors.push({ field: "config", message: "Rule configuration is required." });
  } else if (input.config.version !== 3) {
    errors.push({ field: "config.version", message: "Only V3 rule configuration is supported." });
  } else {
    validateV3Config(input.config, errors);
  }

  return { isValid: errors.length === 0, errors };
}
