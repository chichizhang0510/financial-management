import { dollarsToCents } from "@/domain/money";
import { addCalendarDays, todayIsoDate } from "@/domain/month";
import { autoClassifyUnconfirmed, ingestTransactions, type IncomingTransaction } from "./classify-incoming";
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
      const ingest = ingestTransactions(deps.store);

      while (true) {
        const page = await deps.plaid.syncTransactions(accessToken, cursor);
        const incoming: IncomingTransaction[] = [];
        for (const tx of page.added) {
          incoming.push(await toIncoming(deps.store, item.id, tx));
          added += 1;
        }
        for (const tx of page.modified) {
          incoming.push(await toIncoming(deps.store, item.id, tx));
          modified += 1;
        }
        await ingest(incoming, tags);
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
        const incoming: IncomingTransaction[] = [];
        for (const tx of recent) incoming.push(await toIncoming(deps.store, item.id, tx));
        await ingest(incoming, tags);
        backfilled = incoming.length;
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

    let classification = null;
    if (results.length > 0) {
      await reclassifyStoredTransactions(deps.store);
      // Retry rows whose model call failed earlier (for example Core was offline).
      classification = await autoClassifyUnconfirmed(deps.store)({ limit: 100 });
      await recordBalanceSnapshot(deps.store);
    }

    return { items: results, classification };
  };
}

async function requireItem(store: FinanceStore, itemId: string) {
  const item = await store.getItemById(itemId);
  if (!item) throw new NotFoundError("Plaid item not found.");
  return item;
}

async function toIncoming(
  store: FinanceStore,
  itemId: string,
  tx: PlaidTransactionSnapshot,
): Promise<IncomingTransaction> {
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
  return {
    accountId: account.id,
    source: "plaid",
    externalId: tx.transactionId,
    date: tx.date,
    posted: !tx.pending,
    name: tx.name,
    merchantName: tx.merchantName,
    amountCents: dollarsToCents(tx.amount),
    pfcPrimary: tx.pfcPrimary,
    pfcDetailed: tx.pfcDetailed,
  };
}
