import { classifyTransaction } from "@/domain/category";
import { dollarsToCents } from "@/domain/money";
import { addCalendarDays, todayIsoDate } from "@/domain/month";
import type { MerchantTag } from "@/domain/merchant-tag";
import { NotFoundError } from "./errors";
import { loadMerchantTags, reclassifyStoredTransactions, recordBalanceSnapshot } from "./panel";
import type { FinanceStore, PlaidPort, PlaidTransactionSnapshot } from "./ports";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function syncTransactions(deps: {
  plaid: PlaidPort;
  store: FinanceStore;
  decrypt: (payload: string) => string;
}) {
  return async function run(itemId?: string) {
    const items = itemId
      ? [await requireItem(deps.store, itemId)]
      : await deps.store.listItems();

    const results = [];
    const tags = await loadMerchantTags(deps.store);
    for (const item of items) {
      const accessToken = deps.decrypt(item.accessTokenEncrypted);
      const beforeUpdate = await deps.plaid.transactionsLastUpdate(accessToken);
      const refreshed = await deps.plaid.refreshTransactions(accessToken);
      if (refreshed) {
        for (let i = 0; i < 5; i += 1) {
          await sleep(2000);
          const afterUpdate = await deps.plaid.transactionsLastUpdate(accessToken);
          if (afterUpdate && afterUpdate !== beforeUpdate) break;
        }
      }
      const info = await deps.plaid.getItem(accessToken);
      const now = new Date();
      for (const account of info.accounts) {
        await deps.store.upsertAccount({
          plaidItemId: item.id,
          plaidAccountId: account.plaidAccountId,
          name: account.name,
          officialName: account.officialName,
          mask: account.mask,
          type: account.type,
          subtype: account.subtype,
          balanceCents: account.balanceCents,
          lastSyncedAt: now,
        });
      }

      let cursor = item.syncCursor;
      let added = 0;
      let modified = 0;
      let removed = 0;

      while (true) {
        const page = await deps.plaid.syncTransactions(accessToken, cursor);
        for (const tx of page.added) {
          await applyTransaction(deps.store, item.id, tx, tags);
          added += 1;
        }
        for (const tx of page.modified) {
          await applyTransaction(deps.store, item.id, tx, tags);
          modified += 1;
        }
        for (const externalId of page.removed) {
          await deps.store.markRemovedByExternalId(externalId);
          removed += 1;
        }
        cursor = page.nextCursor;
        if (!page.hasMore) break;
      }

      await deps.store.updateItemCursor(item.id, cursor, now);

      let backfilled = 0;
      try {
        const end = todayIsoDate();
        const start = addCalendarDays(end, -21);
        const recent = await deps.plaid.listTransactionsRange(accessToken, start, end);
        for (const tx of recent) {
          await applyTransaction(deps.store, item.id, tx, tags);
          backfilled += 1;
        }
      } catch {
        backfilled = 0;
      }

      results.push({
        item_id: item.id,
        institution_name: item.institutionName,
        added,
        modified,
        removed,
        backfilled,
      });
    }

    if (results.length > 0) {
      await reclassifyStoredTransactions(deps.store);
      await recordBalanceSnapshot(deps.store);
    }

    return { items: results };
  };
}

async function requireItem(store: FinanceStore, itemId: string) {
  const item = await store.getItemById(itemId);
  if (!item) throw new NotFoundError("Plaid item not found.");
  return item;
}

async function applyTransaction(
  store: FinanceStore,
  itemId: string,
  tx: PlaidTransactionSnapshot,
  tags: MerchantTag[],
) {
  let account = await store.getAccountByPlaidId(tx.plaidAccountId);
  if (!account) {
    account = await store.upsertAccount({
      plaidItemId: itemId,
      plaidAccountId: tx.plaidAccountId,
      name: "Unknown account",
      officialName: null,
      mask: null,
      type: "other",
      subtype: null,
      balanceCents: 0,
    });
  }
  await store.upsertTransaction({
    accountId: account.id,
    source: "plaid",
    externalId: tx.transactionId,
    date: tx.date,
    posted: !tx.pending,
    name: tx.name,
    merchantName: tx.merchantName,
    amountCents: dollarsToCents(tx.amount),
    category: classifyTransaction({
      name: tx.name,
      merchantName: tx.merchantName,
      pfcPrimary: tx.pfcPrimary,
      pfcDetailed: tx.pfcDetailed,
      tags,
    }),
  });
}
