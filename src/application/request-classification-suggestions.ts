import { MODEL_CATEGORIES, UNCONFIRMED, isCategory } from "@/domain/category";
import { ConfigError, ValidationError } from "./errors";
import type { FinanceStore } from "./ports";

const REASON_MAX = 280;
const MAX_PREVIEW = 25;
/** Small batches: a local 14B model answers 5 rows well inside the timeout; 25 rows did not. */
export function coreBatchSize() {
  const value = Number(process.env.LIFEOS_CORE_BATCH_SIZE);
  return Number.isInteger(value) && value >= 1 && value <= 25 ? value : 5;
}
const DEFAULT_TIMEOUT_MS = 180_000;

export type FetchedSuggestion = {
  category: string;
  confidence: number;
  reason: string | null;
  evidence: string[];
};

export type SuggestionMeta = {
  model: string | null;
  promptVersion: string | null;
};

export type SuggestionRequest = {
  id: string;
  name: string;
  merchant_name: string | null;
  amount_cents: number;
  date: string;
  current_category: string;
};

export type FetchedSuggestions = {
  suggestions: Map<string, FetchedSuggestion>;
  invalidIds: Set<string>;
  meta: SuggestionMeta;
};

function coreTimeoutMs() {
  const value = Number(process.env.LIFEOS_CORE_TIMEOUT_MS);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_TIMEOUT_MS;
}

/**
 * Ask LifeOS Core to classify transactions that rules could not place.
 * Never throws: if Core is missing or down, callers keep the rows in "unconfirmed".
 */
export async function tryFetchClassificationSuggestions(transactions: SuggestionRequest[]): Promise<FetchedSuggestions> {
  const suggestions = new Map<string, FetchedSuggestion>();
  const invalidIds = new Set<string>();
  const meta: SuggestionMeta = { model: null, promptVersion: null };
  const coreUrl = process.env.LIFEOS_CORE_URL;
  if (!coreUrl || transactions.length === 0) return { suggestions, invalidIds, meta };

  const batchSize = coreBatchSize();
  for (let index = 0; index < transactions.length; index += batchSize) {
    const chunk = transactions.slice(index, index + batchSize);
    try {
      const response = await fetch(`${coreUrl.replace(/\/$/, "")}/v1/finance/classification-suggestions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ allowed_categories: MODEL_CATEGORIES, transactions: chunk }),
        signal: AbortSignal.timeout(coreTimeoutMs()),
      });
      if (!response.ok) continue;
      const payload = (await response.json()) as { suggestions?: unknown[]; model?: unknown; prompt_version?: unknown };
      if (typeof payload.model === "string") meta.model = payload.model;
      if (typeof payload.prompt_version === "string") meta.promptVersion = payload.prompt_version;
      for (const raw of payload.suggestions ?? []) {
        const parsed = parseSuggestion(raw);
        if (!parsed) continue;
        if (parsed.invalid) {
          suggestions.delete(parsed.id);
          invalidIds.add(parsed.id);
        } else {
          invalidIds.delete(parsed.id);
          suggestions.set(parsed.id, parsed.suggestion);
        }
      }
    } catch {
      // Model output is optional. Rows stay "unconfirmed" and are retried later.
    }
  }
  return { suggestions, invalidIds, meta };
}

function parseSuggestion(
  raw: unknown,
): { id: string; invalid: true } | { id: string; invalid: false; suggestion: FetchedSuggestion } | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const id = typeof row.transaction_id === "string" ? row.transaction_id : "";
  if (!id) return null;
  const category = typeof row.category === "string" ? row.category : "";
  const confidence = typeof row.confidence === "number" && Number.isFinite(row.confidence) ? row.confidence : null;
  if (
    confidence == null ||
    confidence < 0 ||
    confidence > 1 ||
    (category !== "" && !isCategory(category)) ||
    category === UNCONFIRMED
  ) {
    return { id, invalid: true };
  }
  const reason = typeof row.reason === "string" ? row.reason.replace(/\s+/g, " ").trim().slice(0, REASON_MAX) : "";
  const evidence = Array.isArray(row.evidence)
    ? row.evidence.filter((item): item is string => typeof item === "string").map((item) => item.slice(0, 200)).slice(0, 6)
    : [];
  return {
    id,
    invalid: false,
    suggestion: { category: category || "other", confidence, reason: reason || null, evidence },
  };
}

type CoreSuggestion = {
  transaction_id: string;
  category: string;
  confidence: number;
  reason: string;
  evidence: string[];
  needs_review: boolean;
};

/** Read-only preview of what Core would say for chosen transactions. Writes nothing. */
export function requestClassificationSuggestions(store: FinanceStore) {
  return async function run(input: { transaction_ids: string[] }) {
    const ids = [...new Set(input.transaction_ids ?? [])];
    if (ids.length === 0 || ids.length > MAX_PREVIEW) {
      throw new ValidationError("invalid_transaction_ids", `Choose between 1 and ${MAX_PREVIEW} transactions.`);
    }
    const coreUrl = process.env.LIFEOS_CORE_URL;
    if (!coreUrl) {
      throw new ConfigError("lifeos_core_not_configured", "Set LIFEOS_CORE_URL before requesting classification suggestions.");
    }

    const transactions = await store.listTransactions();
    const selected = ids.map((id) => transactions.find((tx) => tx.id === id));
    if (selected.some((tx) => !tx)) {
      throw new ValidationError("unknown_transaction", "One or more selected transactions could not be found.");
    }
    const selectedTransactions = selected as NonNullable<(typeof selected)[number]>[];

    const response = await fetch(`${coreUrl.replace(/\/$/, "")}/v1/finance/classification-suggestions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        allowed_categories: MODEL_CATEGORIES,
        transactions: selectedTransactions.map((tx) => ({
          id: tx.id,
          name: tx.name,
          merchant_name: tx.merchantName,
          amount_cents: tx.amountCents,
          date: tx.date,
          current_category: tx.category,
        })),
      }),
      signal: AbortSignal.timeout(coreTimeoutMs()),
    });
    const payload = (await response.json()) as {
      message?: string;
      suggestions?: CoreSuggestion[];
      model?: string;
      prompt_version?: string;
    };
    if (!response.ok) {
      throw new ConfigError("lifeos_core_unavailable", payload.message ?? "LifeOS Core could not classify transactions.");
    }
    return {
      schema_version: 2,
      mode: "preview" as const,
      model: payload.model ?? null,
      prompt_version: payload.prompt_version ?? null,
      suggestions: payload.suggestions ?? [],
    };
  };
}
