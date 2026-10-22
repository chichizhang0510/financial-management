import type {
  FinanceStore,
  InsertBalanceSnapshotInput,
  PlaidPort,
  AppendClassificationAuditInput,
  CategoryUpdate,
  StoredAccount,
  StoredBalanceSnapshot,
  StoredClassificationAudit,
  StoredPlaidItem,
  StoredMerchantTag,
  StoredTransaction,
  TransactionFilter,
  UpsertAccountInput,
  UpsertItemInput,
  UpsertMerchantTagInput,
  UpsertTransactionInput,
} from "@/application/ports";

export function createMemoryStore(): FinanceStore {
  const items = new Map<string, StoredPlaidItem>();
  const accounts = new Map<string, StoredAccount>();
  const transactions = new Map<string, StoredTransaction>();
  const snapshots = new Map<string, StoredBalanceSnapshot>();
  const tags = new Map<string, StoredMerchantTag>();
  const audits: StoredClassificationAudit[] = [];
  let seq = 1;
  const id = () => `id-${seq++}`;

  return {
    async listItems() {
      return [...items.values()];
    },
    async getItemById(itemId) {
      return items.get(itemId) ?? null;
    },
    async upsertItem(input: UpsertItemInput) {
      const existing = [...items.values()].find((row) => row.plaidItemId === input.plaidItemId);
      const row: StoredPlaidItem = {
        id: existing?.id ?? id(),
        plaidItemId: input.plaidItemId,
        accessTokenEncrypted: input.accessTokenEncrypted,
        institutionId: input.institutionId,
        institutionName: input.institutionName,
        syncCursor: existing?.syncCursor ?? null,
        status: "active",
        lastSyncedAt: existing?.lastSyncedAt ?? null,
      };
      items.set(row.id, row);
      return row;
    },
    async updateItemCursor(itemId, cursor, lastSyncedAt) {
      const row = items.get(itemId);
      if (!row) return;
      items.set(itemId, { ...row, syncCursor: cursor, lastSyncedAt });
    },
    async deleteItem(itemId) {
      items.delete(itemId);
      for (const [key, account] of accounts) {
        if (account.plaidItemId === itemId) {
          accounts.delete(key);
          for (const [txKey, tx] of transactions) {
            if (tx.accountId === account.id) {
              transactions.delete(txKey);
              for (let index = audits.length - 1; index >= 0; index -= 1) {
                if (audits[index]?.transactionId === tx.id) audits.splice(index, 1);
              }
            }
          }
        }
      }
    },
    async listAccounts() {
      return [...accounts.values()];
    },
    async getAccountByPlaidId(plaidAccountId) {
      return [...accounts.values()].find((row) => row.plaidAccountId === plaidAccountId) ?? null;
    },
    async upsertAccount(input: UpsertAccountInput) {
      const existing = [...accounts.values()].find((row) => row.plaidAccountId === input.plaidAccountId);
      const row: StoredAccount = {
        id: existing?.id ?? id(),
        plaidItemId: input.plaidItemId,
        plaidAccountId: input.plaidAccountId,
        name: input.name,
        officialName: input.officialName,
        mask: input.mask,
        type: input.type,
        subtype: input.subtype,
        balanceCents: input.balanceCents,
        includeInCash: existing?.includeInCash ?? input.type === "depository",
        excluded: existing?.excluded ?? false,
        lastSyncedAt: input.lastSyncedAt ?? new Date(),
        institutionName: input.institutionName ?? existing?.institutionName ?? null,
        source: existing?.source ?? input.source ?? "plaid",
      };
      accounts.set(row.id, row);
      return row;
    },
    async listTransactions(filter: TransactionFilter = {}) {
      return [...transactions.values()]
        .filter((tx) => !tx.removed)
        .filter((tx) => (filter.month ? tx.date.startsWith(`${filter.month}-`) : true))
        .filter((tx) => (filter.from ? tx.date >= filter.from : true))
        .filter((tx) => (filter.to ? tx.date <= filter.to : true))
        .filter((tx) => (filter.category ? tx.category === filter.category : true))
        .filter((tx) => (filter.pending === undefined ? true : tx.posted === !filter.pending))
        .filter((tx) => {
          if (!filter.q) return true;
          const q = filter.q.toLowerCase();
          return (
            tx.name.toLowerCase().includes(q) || (tx.merchantName ?? "").toLowerCase().includes(q)
          );
        })
        .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
    },
    async getTransactionByExternalId(externalId) {
      return [...transactions.values()].find((row) => row.externalId === externalId) ?? null;
    },
    async updateTransactionCategory(id, category, patch?: CategoryUpdate) {
      const row = [...transactions.values()].find((tx) => tx.id === id);
      if (!row || (row.categoryConfirmed && !patch?.confirm)) return;
      const next: StoredTransaction = { ...row, category };
      if (patch?.confirm) {
        next.categoryConfirmed = true;
        next.categorySource = "human";
        next.categoryConfidenceMilli = null;
        next.categoryReason = null;
        next.reviewFlag = null;
        next.suggestedCategory = null;
        next.categoryEvidence = [];
      } else if (patch) {
        if (patch.source) next.categorySource = patch.source;
        if ("confidenceMilli" in patch) next.categoryConfidenceMilli = patch.confidenceMilli ?? null;
        if ("reason" in patch) next.categoryReason = patch.reason ?? null;
        if ("reviewFlag" in patch) next.reviewFlag = patch.reviewFlag ?? null;
        if ("suggestedCategory" in patch) next.suggestedCategory = patch.suggestedCategory ?? null;
        if ("evidence" in patch) next.categoryEvidence = patch.evidence ?? [];
      }
      transactions.set(row.id, next);
    },
    async upsertTransaction(input: UpsertTransactionInput) {
      const existing = [...transactions.values()].find((row) => row.externalId === input.externalId);
      const row: StoredTransaction = existing
        ? {
            ...existing,
            accountId: input.accountId,
            source: input.source,
            date: input.date,
            posted: input.posted,
            name: input.name,
            merchantName: input.merchantName,
            amountCents: input.amountCents,
            removed: false,
          }
        : {
            id: id(),
            accountId: input.accountId,
            source: input.source,
            externalId: input.externalId,
            date: input.date,
            posted: input.posted,
            name: input.name,
            merchantName: input.merchantName,
            amountCents: input.amountCents,
            category: input.category,
            excluded: false,
            obligationId: null,
            removed: false,
            categorySource: input.categorySource ?? "rule",
            categoryConfidenceMilli: input.categoryConfidenceMilli ?? null,
            categoryReason: input.categoryReason ?? null,
            categoryConfirmed: input.categoryConfirmed ?? false,
            reviewFlag: input.reviewFlag ?? null,
            suggestedCategory: input.suggestedCategory ?? null,
            categoryEvidence: input.categoryEvidence ?? [],
          };
      transactions.set(row.id, row);
      return row;
    },
    async appendClassificationAudit(input: AppendClassificationAuditInput) {
      const row: StoredClassificationAudit = {
        id: id(),
        createdAt: new Date(),
        previousCategory: null,
        suggestedCategory: null,
        evidence: [],
        model: null,
        promptVersion: null,
        ...input,
      } as StoredClassificationAudit;
      audits.push(row);
      return row;
    },
    async listClassificationAudits(transactionId) {
      return audits.filter((row) => (transactionId ? row.transactionId === transactionId : true));
    },
    async markRemovedByExternalId(externalId) {
      for (const [key, tx] of transactions) {
        if (tx.externalId === externalId) transactions.set(key, { ...tx, removed: true });
      }
    },
    async insertBalanceSnapshot(input: InsertBalanceSnapshotInput) {
      const row: StoredBalanceSnapshot = { id: id(), ...input };
      snapshots.set(row.id, row);
      return row;
    },
    async listBalanceSnapshots() {
      return [...snapshots.values()].sort(
        (a, b) => a.asOfDate.localeCompare(b.asOfDate) || a.capturedAt.getTime() - b.capturedAt.getTime(),
      );
    },
    async listMerchantTags() {
      return [...tags.values()].sort((a, b) => a.needle.localeCompare(b.needle));
    },
    async upsertMerchantTag(input: UpsertMerchantTagInput) {
      const existing = [...tags.values()].find((row) => row.needle === input.needle);
      const row: StoredMerchantTag = {
        id: existing?.id ?? id(),
        needle: input.needle,
        category: input.category,
        source: input.source,
        label: input.label,
      };
      tags.set(row.id, row);
      return row;
    },
    async deleteMerchantTag(needle) {
      for (const [key, row] of tags) {
        if (row.needle === needle) tags.delete(key);
      }
    },
  };
}

export function createFakePlaid(opts?: {
  pages?: Array<{
    added?: Array<{
      transactionId: string;
      plaidAccountId?: string;
      date: string;
      pending?: boolean;
      name: string;
      merchantName?: string | null;
      amount: number;
      pfcPrimary?: string | null;
      pfcDetailed?: string | null;
    }>;
    modified?: [];
    removed?: string[];
    nextCursor: string;
    hasMore: boolean;
  }>;
}): PlaidPort {
  const pages = opts?.pages ?? [
    {
      added: [
        {
          transactionId: "tx-1",
          date: "2026-08-12",
          name: "SAFEWAY",
          merchantName: "Safeway",
          amount: 47.82,
          pfcPrimary: "FOOD_AND_DRINK",
          pfcDetailed: "FOOD_AND_DRINK_GROCERIES",
        },
        {
          transactionId: "tx-2",
          date: "2026-08-10",
          name: "PAYROLL",
          merchantName: null,
          amount: -3200,
          pfcPrimary: "INCOME",
          pfcDetailed: "INCOME_WAGES",
        },
      ],
      nextCursor: "cursor-end",
      hasMore: false,
    },
  ];
  let calls = 0;

  return {
    isConfigured: () => true,
    environment: () => "sandbox",
    createLinkToken: async () => "link-sandbox-test",
    exchangePublicToken: async () => ({ accessToken: "access-sandbox-test", plaidItemId: "item-plaid-1" }),
    async getItem() {
      return {
        plaidItemId: "item-plaid-1",
        institutionId: "ins_1",
        institutionName: "First Platypus Bank",
        accounts: [
          {
            plaidAccountId: "acct-1",
            name: "Plaid Checking",
            officialName: "Plaid Gold Standard 0% Interest Checking",
            mask: "0000",
            type: "depository",
            subtype: "checking",
            balanceCents: 110000,
          },
        ],
      };
    },
    async syncTransactions() {
      const page = pages[Math.min(calls, pages.length - 1)] ?? {
        added: [],
        nextCursor: "cursor-end",
        hasMore: false,
      };
      calls += 1;
      return {
        added: (page.added ?? []).map((tx) => ({
          transactionId: tx.transactionId,
          plaidAccountId: tx.plaidAccountId ?? "acct-1",
          date: tx.date,
          pending: tx.pending ?? false,
          name: tx.name,
          merchantName: tx.merchantName ?? null,
          amount: tx.amount,
          pfcPrimary: tx.pfcPrimary ?? null,
          pfcDetailed: tx.pfcDetailed ?? null,
        })),
        modified: [],
        removed: page.removed ?? [],
        nextCursor: page.nextCursor,
        hasMore: page.hasMore,
      };
    },
    async refreshTransactions() {
      return false;
    },
    async transactionsLastUpdate() {
      return null;
    },
    async listTransactionsRange() {
      return [];
    },
    async removeItem() {},
  };
}
