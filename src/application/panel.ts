import { AGENT_MERCHANT_TAGS } from "./agent-merchant-tags";
import { UNCONFIRMED, classifyByRules, classifyTransaction, isCategory } from "@/domain/category";
import { todayIsoDate } from "@/domain/month";
import type { MerchantTag } from "@/domain/merchant-tag";
import { lookupMerchantTag, merchantHaystack } from "@/domain/merchant-tag";
import { cashTotals } from "@/domain/spend";
import type { SpendTxn } from "@/domain/spend";
import type { FinanceStore, StoredAccount, StoredMerchantTag, StoredTransaction } from "./ports";

export const STALE_MS = 48 * 60 * 60 * 1000;

export type DashboardAlert = {
  id: string;
  level: "info" | "warning" | "error";
  message: string;
  href: string;
};

export function toSpendTxn(tx: StoredTransaction): SpendTxn {
  return {
    posted: tx.posted,
    excluded: tx.excluded || tx.removed,
    date: tx.date,
    category: tx.category,
    amountCents: tx.amountCents,
    obligationId: tx.obligationId,
  };
}

export function toNamedTxn(tx: StoredTransaction) {
  return {
    ...toSpendTxn(tx),
    id: tx.id,
    name: tx.name,
    merchantName: tx.merchantName,
  };
}

export function toAccountDto(account: StoredAccount) {
  return {
    id: account.id,
    name: account.name,
    institution_name: account.institutionName,
    mask: account.mask,
    type: account.type,
    subtype: account.subtype,
    balance_cents: account.balanceCents,
    include_in_cash: account.includeInCash,
  };
}

export function toTxDto(tx: StoredTransaction) {
  return {
    id: tx.id,
    date: tx.date,
    name: tx.name,
    merchant_name: tx.merchantName,
    amount_cents: tx.amountCents,
    category: tx.category,
    posted: tx.posted,
  };
}

export function latestSync(
  items: Array<{ lastSyncedAt: Date | null }>,
  accounts: Array<{ lastSyncedAt: Date | null }>,
): Date | null {
  const stamps = [...items, ...accounts]
    .map((row) => row.lastSyncedAt)
    .filter((value): value is Date => value instanceof Date);
  if (stamps.length === 0) return null;
  return new Date(Math.max(...stamps.map((d) => d.getTime())));
}

export function phase1Alerts(input: {
  connected: boolean;
  lastSyncedAt: Date | null;
  stale: boolean;
}): DashboardAlert[] {
  if (!input.connected) {
    return [
      {
        id: "no_bank",
        level: "warning",
        message: "Connect a bank on /accounts to load balances and transactions.",
        href: "/accounts",
      },
    ];
  }
  if (!input.lastSyncedAt) {
    return [
      {
        id: "never_synced",
        level: "warning",
        message: "Bank is connected but transactions have not been synced yet.",
        href: "/accounts",
      },
    ];
  }
  if (input.stale) {
    return [
      {
        id: "stale_sync",
        level: "warning",
        message: "Last sync was more than 48 hours ago.",
        href: "/accounts",
      },
    ];
  }
  return [];
}

export async function recordBalanceSnapshot(store: FinanceStore, now = new Date()) {
  const accounts = (await store.listAccounts()).filter((account) => !account.excluded);
  if (accounts.length === 0) return null;
  const totals = cashTotals(accounts);
  return store.insertBalanceSnapshot({
    capturedAt: now,
    asOfDate: todayIsoDate(now),
    cashTotalCents: totals.cashTotalCents,
    liquidNetWorthCents: totals.liquidNetWorthCents,
  });
}

export async function seedAgentMerchantTags(store: FinanceStore) {
  const existing = await store.listMerchantTags();
  const keep = new Set(AGENT_MERCHANT_TAGS.map((tag) => tag.needle.toUpperCase()));
  const userNeedles = new Set(
    existing.filter((tag) => tag.source === "user").map((tag) => tag.needle.toUpperCase()),
  );
  for (const row of existing) {
    if (row.source === "agent" && !keep.has(row.needle.toUpperCase())) {
      await store.deleteMerchantTag(row.needle);
    }
  }
  for (const tag of AGENT_MERCHANT_TAGS) {
    if (userNeedles.has(tag.needle.toUpperCase())) continue;
    await store.upsertMerchantTag({ ...tag, source: "agent" });
  }
}

export function toDomainTags(rows: StoredMerchantTag[]): MerchantTag[] {
  return rows.flatMap((row) => {
    if (!isCategory(row.category)) return [];
    if (row.source !== "agent" && row.source !== "user") return [];
    return [
      {
        needle: row.needle,
        category: row.category,
        source: row.source,
        label: row.label,
      },
    ];
  });
}

export async function loadMerchantTags(store: FinanceStore): Promise<MerchantTag[]> {
  await seedAgentMerchantTags(store);
  return toDomainTags(await store.listMerchantTags());
}

/**
 * Re-apply rules to stored rows. Runs after every sync and every merchant-rule change.
 * - Rows a human set are never touched.
 * - A rule (built-in or merchant rule) overrides an earlier model or "unconfirmed" result.
 * - Old unmatched "other" rows move to "unconfirmed" (one-time backfill, idempotent).
 * Each change writes an audit row with the previous category.
 */
export async function reclassifyStoredTransactions(store: FinanceStore) {
  const tags = await loadMerchantTags(store);
  const txs = await store.listTransactions();
  let changed = 0;
  for (const tx of txs) {
    if (tx.categoryConfirmed || tx.categorySource === "human") continue;
    const next = classifyTransaction({ name: tx.name, merchantName: tx.merchantName, tags });

    if (next !== "other") {
      const staleProposal =
        tx.suggestedCategory != null ||
        tx.categoryEvidence.length > 0 ||
        tx.categoryConfidenceMilli != null ||
        tx.categoryReason != null;
      if (next === tx.category && tx.categorySource === "rule") {
        // Same answer as before; only tidy rows that still carry an old AI proposal.
        if (staleProposal) {
          await store.updateTransactionCategory(tx.id, next, {
            reason: null,
            confidenceMilli: null,
            suggestedCategory: null,
            evidence: [],
          });
        }
        continue;
      }
      // The rule's result replaces any earlier AI proposal on the row.
      await store.updateTransactionCategory(tx.id, next, {
        source: "rule",
        reviewFlag: null,
        reason: null,
        confidenceMilli: null,
        suggestedCategory: null,
        evidence: [],
      });
      await store.appendClassificationAudit({
        transactionId: tx.id,
        action: "rule_reclassify",
        source: "rule",
        category: next,
        previousCategory: tx.category,
        confidenceMilli: null,
        reason: null,
        reviewFlag: null,
      });
      changed += 1;
      continue;
    }

    if (tx.category === "other" && (tx.categorySource === "rule" || tx.categorySource === "undetermined")) {
      await store.updateTransactionCategory(tx.id, UNCONFIRMED, {
        source: "undetermined",
        reviewFlag: "undetermined",
      });
      await store.appendClassificationAudit({
        transactionId: tx.id,
        action: "unknown_backfill",
        source: "undetermined",
        category: UNCONFIRMED,
        previousCategory: tx.category,
        confidenceMilli: null,
        reason: "No rule matched; moved from other to unconfirmed.",
        reviewFlag: "undetermined",
      });
      changed += 1;
    }
  }
  return { changed };
}

export function tagForTransaction(tx: Pick<StoredTransaction, "name" | "merchantName">, tags: MerchantTag[]) {
  return lookupMerchantTag(merchantHaystack(tx.name, tx.merchantName), tags);
}

export function tagSourceForDisplay(
  tx: Pick<StoredTransaction, "name" | "merchantName">,
  tags: MerchantTag[],
): "user" | "agent" | null {
  const hay = merchantHaystack(tx.name, tx.merchantName);
  if (lookupMerchantTag(hay, tags, "user")) return "user";
  if (classifyByRules(tx) !== "other") return null;
  return lookupMerchantTag(hay, tags, "agent") ? "agent" : null;
}

export function freshnessPayload(lastSyncedAt: Date | null) {
  return {
    last_synced_at: lastSyncedAt ? lastSyncedAt.toISOString() : null,
    deals_ok: true,
  };
}
