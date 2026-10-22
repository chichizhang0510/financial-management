import { currentYearMonth, parseIsoDate, parseYearMonth } from "@/domain/month";
import { ValidationError } from "./errors";
import { loadMerchantTags, tagSourceForDisplay } from "./panel";
import type { FinanceStore, TransactionFilter } from "./ports";

export function listTransactions(store: FinanceStore) {
  return async function run(filter: TransactionFilter = {}) {
    const tags = await loadMerchantTags(store);
    if (filter.from || filter.to) {
      assertIsoDate(filter.from, "from");
      assertIsoDate(filter.to, "to");
      const transactions = await store.listTransactions(filter);
      return {
        month: filter.month ?? currentYearMonth(),
        from: filter.from ?? null,
        to: filter.to ?? null,
        transactions: transactions.map((tx) => toDto(tx, tags)),
      };
    }

    const month = filter.month ?? currentYearMonth();
    try {
      parseYearMonth(month);
    } catch {
      throw new ValidationError("invalid_month", "month must be YYYY-MM.");
    }
    const transactions = await store.listTransactions({ ...filter, month });
    return {
      month,
      from: null,
      to: null,
      transactions: transactions.map((tx) => toDto(tx, tags)),
    };
  };
}

function assertIsoDate(value: string | undefined, field: string) {
  if (!value) return;
  try {
    parseIsoDate(value);
  } catch {
    throw new ValidationError("invalid_date", `${field} must be YYYY-MM-DD.`);
  }
}

function toDto(
  tx: Awaited<ReturnType<FinanceStore["listTransactions"]>>[number],
  tags: Awaited<ReturnType<typeof loadMerchantTags>>,
) {
  return {
    id: tx.id,
    account_id: tx.accountId,
    date: tx.date,
    name: tx.name,
    merchant_name: tx.merchantName,
    amount_cents: tx.amountCents,
    category: tx.category,
    posted: tx.posted,
    excluded: tx.excluded,
    source: tx.source,
    tag_source: tagSourceForDisplay(tx, tags),
    category_source: tx.categorySource,
    category_confidence: tx.categoryConfidenceMilli == null ? null : tx.categoryConfidenceMilli / 1000,
    category_reason: tx.categoryReason,
    category_confirmed: tx.categoryConfirmed,
    category_evidence: tx.categoryEvidence,
    suggested_category: tx.suggestedCategory,
    review_flag: tx.reviewFlag,
  };
}
