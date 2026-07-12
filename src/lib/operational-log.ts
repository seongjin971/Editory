type OperationalLogLevel = "error" | "info" | "warn";

type OperationalLogOutcome =
  | "degraded"
  | "failed"
  | "started"
  | "succeeded";

type OperationalLogEventName =
  | "ai.analysis.fallback"
  | "ai.analysis.request";

export type OperationalLogInput = {
  durationMs?: number;
  errorCode?: string;
  event: OperationalLogEventName;
  fallbackProvider?: "mock";
  httpStatus?: number;
  level: OperationalLogLevel;
  model?: string;
  outcome: OperationalLogOutcome;
  provider: "openai";
  providerRequestId?: string;
  timeoutMs?: number;
};

type SafeOperationalRecord = Record<
  string,
  boolean | number | string | null | undefined
>;

const MAX_LABEL_LENGTH = 120;
const SECRET_SHAPES = [
  /\bsk-[a-z0-9_-]{8,}\b/i,
  /\bbearer\s+[a-z0-9._~+\/-]+=*/i,
  /\b(?:api[_-]?key|password|secret|session|token)\b/i,
];

/**
 * Emits an allow-listed operational event. This API intentionally has no
 * message, prompt, manuscript, error object, or arbitrary metadata field.
 */
export function logOperationalEvent(input: OperationalLogInput) {
  const record: SafeOperationalRecord = {
    timestamp: new Date().toISOString(),
    event: input.event,
    level: input.level,
    outcome: input.outcome,
    provider: input.provider,
    releaseSha: sanitizeLabel(process.env.RELEASE_SHA) ?? "unknown",
  };

  addSafeLabel(record, "model", input.model);
  addSafeLabel(record, "errorCode", input.errorCode);
  addSafeLabel(record, "fallbackProvider", input.fallbackProvider);
  addSafeLabel(record, "providerRequestId", input.providerRequestId);
  addSafeInteger(record, "durationMs", input.durationMs);
  addSafeInteger(record, "httpStatus", input.httpStatus);
  addSafeInteger(record, "timeoutMs", input.timeoutMs);

  try {
    const serialized = JSON.stringify(record);

    if (input.level === "error") {
      console.error(serialized);
    } else if (input.level === "warn") {
      console.warn(serialized);
    } else {
      console.info(serialized);
    }
  } catch {
    // Logging must never change the application result. Keep the fallback
    // constant so a serialization failure cannot expose caller data.
    console.error(
      '{"event":"operational_log.failure","level":"error","outcome":"failed"}',
    );
  }
}

function addSafeInteger(
  record: SafeOperationalRecord,
  key: string,
  value: number | undefined,
) {
  if (value === undefined || !Number.isFinite(value)) {
    return;
  }

  record[key] = Math.max(0, Math.round(value));
}

function addSafeLabel(
  record: SafeOperationalRecord,
  key: string,
  value: string | undefined,
) {
  const sanitized = sanitizeLabel(value);

  if (sanitized) {
    record[key] = sanitized;
  }
}

function sanitizeLabel(value: string | undefined) {
  if (!value) {
    return undefined;
  }

  const singleLine = value.replace(/[\r\n\t]+/g, " ").trim();

  if (!singleLine || SECRET_SHAPES.some((pattern) => pattern.test(singleLine))) {
    return "redacted";
  }

  return singleLine
    .replace(/[^a-z0-9._:/-]+/gi, "_")
    .slice(0, MAX_LABEL_LENGTH);
}
