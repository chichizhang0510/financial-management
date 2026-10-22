import { UNCONFIRMED, classifyTransaction, isCategory, type Category } from "@/domain/category";
import type { MerchantTag } from "@/domain/merchant-tag";
import { loadMerchantTags, reclassifyStoredTransactions } from "./panel";
import type { ClassificationAction, FinanceStore, StoredTransaction } from "./ports";
import {
  coreBatchSize,
  tryFetchClassificationSuggestions,
  type FetchedSuggestion,
  type SuggestionMeta,
} from "./request-classification-suggestions";

/**
 * At or above this confidence a model category is applied directly (and counted in spend),
 * marked as model-made and unconfirmed. Below it the row goes to "unconfirmed" with the
 * proposal kept, so the operator can accept it in one click if they ever look.
 */
export const AUTO_APPLY_CONFIDENCE = 0.8;

export type IncomingTransaction = {
  accountId: string;
  source: string;
  externalId: string;
  date: string;
  posted: boolean;
  name: string;
  merchantName: string | null;
  amountCents: number;
  pfcPrimary?: string | null;
  pfcDetailed?: string | null;
};

export type IncomingDecision = {
  category: Category;
  source: StoredTransaction["categorySource"];
  action: ClassificationAction;
  confidenceMilli: number | null;
  reason: string | null;
  reviewFlag: StoredTransaction["reviewFlag"];
  suggestedCategory: string | null;
  evidence: string[];
};

/** `ruleCategory` uses "other" to mean "no rule matched". */
export function decideIncomingClassification(input: {
  ruleCategory: Category;
  suggestion: FetchedSuggestion | null;
  invalid: boolean;
}): IncomingDecision {
  if (input.ruleCategory !== "other") {
    return {
      category: input.ruleCategory,
      source: "rule",
      action: "rule",
      confidenceMilli: null,
      reason: null,
      reviewFlag: null,
      suggestedCategory: null,
      evidence: [],
    };
  }
  if (input.invalid) {
    return {
      category: UNCONFIRMED,
      source: "undetermined",
      action: "model_unsure",
      confidenceMilli: null,
      reason: null,
      reviewFlag: "invalid_model_output",
      suggestedCategory: null,
      evidence: [],
    };
  }
  const suggestion = input.suggestion;
  if (!suggestion) {
    // No model answer (Core off or down). Kept retryable: no reason, no suggestion.
    return {
      category: UNCONFIRMED,
      source: "undetermined",
      action: "model_unsure",
      confidenceMilli: null,
      reason: null,
      reviewFlag: "undetermined",
      suggestedCategory: null,
      evidence: [],
    };
  }
  const confidenceMilli = Math.round(suggestion.confidence * 1000);
  const specific = isCategory(suggestion.category) && suggestion.category !== "other";
  if (specific && suggestion.confidence >= AUTO_APPLY_CONFIDENCE) {
    return {
      category: suggestion.category as Category,
      source: "model",
      action: "model_applied",
      confidenceMilli,
      reason: suggestion.reason,
      reviewFlag: null,
      suggestedCategory: suggestion.category,
      evidence: suggestion.evidence,
    };
  }
  return {
    category: UNCONFIRMED,
    source: "undetermined",
    action: "model_unsure",
    confidenceMilli,
    // A model answer always leaves a reason so the row is not retried on every sync.
    reason: suggestion.reason ?? "The model could not identify this merchant.",
    reviewFlag: specific ? "low_confidence" : "undetermined",
    suggestedCategory: specific ? suggestion.category : null,
    evidence: suggestion.evidence,
  };
}

export function ingestTransactions(store: FinanceStore) {
  return async function run(inputs: IncomingTransaction[], tags: MerchantTag[] = []) {
    const deduped = [...new Map(inputs.map((input) => [input.externalId, input])).values()];
    const novel: IncomingTransaction[] = [];
    for (const input of deduped) {
      const existing = await store.getTransactionByExternalId(input.externalId);
      if (existing) {
        await store.upsertTransaction({ ...input, category: existing.category });
        continue;
      }
      novel.push(input);
    }

    const unresolved = novel.filter((input) => ruleCategory(input, tags) === "other");
    const model = await tryFetchClassificationSuggestions(
      unresolved.map((input) => ({
        id: input.externalId,
        name: input.name,
        merchant_name: input.merchantName,
        amount_cents: input.amountCents,
        date: input.date,
        current_category: UNCONFIRMED,
      })),
    );

    let created = 0;
    for (const input of novel) {
      const decision = decideIncomingClassification({
        ruleCategory: ruleCategory(input, tags),
        suggestion: model.suggestions.get(input.externalId) ?? null,
        invalid: model.invalidIds.has(input.externalId),
      });
      const row = await store.upsertTransaction({
        accountId: input.accountId,
        source: input.source,
        externalId: input.externalId,
        date: input.date,
        posted: input.posted,
        name: input.name,
        merchantName: input.merchantName,
        amountCents: input.amountCents,
        category: decision.category,
        categorySource: decision.source,
        categoryConfidenceMilli: decision.confidenceMilli,
        categoryReason: decision.reason,
        categoryConfirmed: false,
        reviewFlag: decision.reviewFlag,
        suggestedCategory: decision.suggestedCategory,
        categoryEvidence: decision.evidence,
      });
      await appendDecisionAudit(store, row.id, null, decision, decision.source === "rule" ? null : model.meta);
      created += 1;
    }
    return { created };
  };
}

/**
 * Send "unconfirmed" rows through the model again. By default only rows that never got a
 * model answer (Core was down); `includeAnswered` also retries rows the model was unsure about.
 */
export function autoClassifyUnconfirmed(store: FinanceStore) {
  return async function run(options: { includeAnswered?: boolean; limit?: number } = {}) {
    const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
    // Apply rules and move legacy unmatched "other" rows to "unconfirmed" first.
    await reclassifyStoredTransactions(store);
    const tags = await loadMerchantTags(store);
    const candidates = (await store.listTransactions())
      .filter((tx) => tx.category === UNCONFIRMED && !tx.categoryConfirmed && tx.categorySource !== "human")
      .filter((tx) => options.includeAnswered || (tx.categoryReason == null && tx.suggestedCategory == null))
      .slice(0, limit);

    let applied = 0;
    let unsure = 0;
    let unanswered = 0;
    // One small batch at a time, saved as soon as it returns, so a slow model or an
    // interrupted request keeps the progress already made.
    const batchSize = coreBatchSize();
    for (let index = 0; index < candidates.length; index += batchSize) {
      const batch = candidates.slice(index, index + batchSize);
      const model = await tryFetchClassificationSuggestions(
        batch
          .filter((tx) => classifyTransaction({ name: tx.name, merchantName: tx.merchantName, tags }) === "other")
          .map((tx) => ({
            id: tx.id,
            name: tx.name,
            merchant_name: tx.merchantName,
            amount_cents: tx.amountCents,
            date: tx.date,
            current_category: tx.category,
          })),
      );
      for (const tx of batch) {
        const decision = decideIncomingClassification({
          ruleCategory: classifyTransaction({ name: tx.name, merchantName: tx.merchantName, tags }),
          suggestion: model.suggestions.get(tx.id) ?? null,
          invalid: model.invalidIds.has(tx.id),
        });
        const answered = decision.source === "rule" || model.suggestions.has(tx.id) || model.invalidIds.has(tx.id);
        if (!answered) {
          unanswered += 1;
          continue;
        }
        await store.updateTransactionCategory(tx.id, decision.category, {
          source: decision.source,
          confidenceMilli: decision.confidenceMilli,
          reason: decision.reason,
          reviewFlag: decision.reviewFlag,
          suggestedCategory: decision.suggestedCategory,
          evidence: decision.evidence,
        });
        await appendDecisionAudit(store, tx.id, tx.category, decision, decision.source === "rule" ? null : model.meta);
        if (decision.category === UNCONFIRMED) unsure += 1;
        else applied += 1;
      }
    }
    return { checked: candidates.length, applied, still_unconfirmed: unsure, no_model_answer: unanswered };
  };
}

async function appendDecisionAudit(
  store: FinanceStore,
  transactionId: string,
  previousCategory: string | null,
  decision: IncomingDecision,
  meta: SuggestionMeta | null,
) {
  await store.appendClassificationAudit({
    transactionId,
    action: decision.action,
    source: decision.source,
    category: decision.category,
    previousCategory,
    suggestedCategory: decision.suggestedCategory,
    confidenceMilli: decision.confidenceMilli,
    reason: decision.reason,
    evidence: decision.evidence,
    reviewFlag: decision.reviewFlag,
    model: meta?.model ?? null,
    promptVersion: meta?.promptVersion ?? null,
  });
}

function ruleCategory(input: IncomingTransaction, tags: MerchantTag[]): Category {
  return classifyTransaction({
    name: input.name,
    merchantName: input.merchantName,
    pfcPrimary: input.pfcPrimary,
    pfcDetailed: input.pfcDetailed,
    tags,
  });
}
