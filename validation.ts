export type ValidationSeverity = "ok" | "info" | "warning" | "error";

export interface ParsedNumberResult {
  value: number;
  severity: ValidationSeverity;
  message: string | null;
}

export interface ParsedOptionalNumberResult {
  value: number | null;
  severity: ValidationSeverity;
  message: string | null;
}

export const HIGH_MONTHLY_VIEWS_WARN = 1_000_000_000; // 1 billion / month
export const MAX_SAFE_MONTHLY_VIEWS = 10_000_000_000; // 10 billion / month cap
export const MAX_SAFE_RPM_USD = 1_000;

export function parseViewInput(raw: string, fieldLabel: string): ParsedNumberResult {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return {
      value: 0,
      severity: "info",
      message: `${fieldLabel} is blank — treated as 0.`,
    };
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
    return {
      value: 0,
      severity: "error",
      message: `${fieldLabel} is not a valid finite number — using 0.`,
    };
  }

  if (parsed < 0) {
    return {
      value: 0,
      severity: "error",
      message: `${fieldLabel} cannot be negative — using 0.`,
    };
  }

  if (parsed > MAX_SAFE_MONTHLY_VIEWS) {
    return {
      value: MAX_SAFE_MONTHLY_VIEWS,
      severity: "error",
      message: `${fieldLabel} exceeds 10 billion/month — capped at 10,000,000,000 to prevent overflow.`,
    };
  }

  if (parsed > HIGH_MONTHLY_VIEWS_WARN) {
    return {
      value: parsed,
      severity: "warning",
      message: `Very large ${fieldLabel.toLowerCase()} (over 1B/month). Double-check for extra zeros.`,
    };
  }

  return {
    value: parsed,
    severity: "ok",
    message: null,
  };
}

export function parseRpmInput(
  raw: string,
  format: "longForm" | "shorts"
): ParsedOptionalNumberResult {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { value: null, severity: "ok", message: null };
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
    return {
      value: null,
      severity: "error",
      message: "Enter a valid finite USD number.",
    };
  }

  if (parsed < 0) {
    return {
      value: 0,
      severity: "error",
      message: "RPM cannot be negative — using $0.00.",
    };
  }

  if (parsed > MAX_SAFE_RPM_USD) {
    return {
      value: MAX_SAFE_RPM_USD,
      severity: "error",
      message: "RPM exceeds $1,000/1k — capped at $1,000.",
    };
  }

  if (format === "longForm" && parsed > 100) {
    return {
      value: parsed,
      severity: "warning",
      message:
        "Unusually high Long-form RPM (>$100/1k). Check that this is USD per 1,000 views, not INR or total revenue.",
    };
  }

  if (format === "shorts" && parsed > 5) {
    return {
      value: parsed,
      severity: "warning",
      message:
        "Unusually high Shorts RPM (>$5/1k). Typical Shorts RPM is $0.01–$0.35 USD per 1,000 views.",
    };
  }

  return { value: parsed, severity: "ok", message: null };
}
