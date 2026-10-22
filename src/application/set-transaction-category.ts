import { UNCONFIRMED, isCategory } from "@/domain/category";
import { merchantKey } from "@/domain/merchant-tag";
import { NotFoundError, ValidationError } from "./errors";
import { loadMerchantTags, reclassifyStoredTransactions, tagForTransaction } from "./panel";
import type { FinanceStore } from "./ports";

/**
 * "merchant" (default): set this row and remember the merchant, so future and past
 * unconfirmed/model/rule rows from the same merchant follow. "single": this row only.
 */
export type CategoryScope = "merchant" | "single";

export function setTransactionCategory(store: FinanceStore) {
  return async function run(id: string, category: string, scope: CategoryScope = "merchant") {
    if (!isCategory(category) || category === UNCONFIRMED) {
      throw new ValidationError("invalid_category", "Unknown category.");
    }
    if (scope !== "merchant" && scope !== "single") {
      throw new ValidationError("invalid_scope", "scope must be merchant or single.");
    }
    const txs = await store.listTransactions();
    const tx = txs.find((row) => row.id === id);
    if (!tx) throw new NotFoundError("Transaction not found.");

    if (scope === "single") {
      await store.updateTransactionCategory(id, category, { confirm: true });
      await store.appendClassificationAudit({
        transactionId: id,
        action: "human_single",
        source: "human",
        category,
        previousCategory: tx.category,
        suggestedCategory: tx.suggestedCategory,
        confidenceMilli: null,
        reason: null,
        reviewFlag: null,
      });
      return { category, scope, needle: null, updated: 1 };
    }

    const tags = await loadMerchantTags(store);
    const existing = tagForTransaction(tx, tags);
    const needle = existing?.needle ?? merchantKey(tx.name, tx.merchantName);
    if (!needle) {
      throw new ValidationError("invalid_merchant", "Could not derive a merchant tag.");
    }

    await store.upsertMerchantTag({
      needle,
      category,
      source: "user",
      label: tx.merchantName?.trim() || needle,
    });
    await store.updateTransactionCategory(id, category, { confirm: true });
    await store.appendClassificationAudit({
      transactionId: id,
      action: "human_merchant_rule",
      source: "human",
      category,
      previousCategory: tx.category,
      suggestedCategory: tx.suggestedCategory,
      confidenceMilli: null,
      reason: `Merchant rule: ${needle}`,
      reviewFlag: null,
    });
    await reclassifyStoredTransactions(store);
    const nextTags = await loadMerchantTags(store);
    const updated = (await store.listTransactions()).filter(
      (row) => tagForTransaction(row, nextTags)?.needle.toUpperCase() === needle.toUpperCase(),
    );
    return { category, scope, needle, updated: updated.length };
  };
}
