import { isCategory } from "@/domain/category";
import { merchantKey } from "@/domain/merchant-tag";
import { NotFoundError, ValidationError } from "./errors";
import { loadMerchantTags, reclassifyStoredTransactions, tagForTransaction } from "./panel";
import type { FinanceStore } from "./ports";

export function setTransactionCategory(store: FinanceStore) {
  return async function run(id: string, category: string) {
    if (!isCategory(category)) {
      throw new ValidationError("invalid_category", "Unknown category.");
    }
    const txs = await store.listTransactions();
    const tx = txs.find((row) => row.id === id);
    if (!tx) throw new NotFoundError("Transaction not found.");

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
    await reclassifyStoredTransactions(store);
    const nextTags = await loadMerchantTags(store);
    const updated = (await store.listTransactions()).filter(
      (row) => tagForTransaction(row, nextTags)?.needle.toUpperCase() === needle.toUpperCase(),
    );
    return {
      category,
      needle,
      updated: updated.length,
    };
  };
}
