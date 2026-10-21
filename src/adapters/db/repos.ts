import type { PrismaClient } from "@prisma/client";
import type {
  FinanceStore,
  InsertBalanceSnapshotInput,
  StoredAccount,
  StoredBalanceSnapshot,
  StoredPlaidItem,
  StoredTransaction,
  TransactionFilter,
  StoredMerchantTag,
  UpsertAccountInput,
  UpsertItemInput,
  UpsertMerchantTagInput,
  UpsertTransactionInput,
} from "@/application/ports";

function mapItem(row: {
  id: string;
  plaidItemId: string;
  accessTokenEncrypted: string;
  institutionId: string | null;
  institutionName: string | null;
  syncCursor: string | null;
  status: string;
  lastSyncedAt: Date | null;
}): StoredPlaidItem {
  return {
    id: row.id,
    plaidItemId: row.plaidItemId,
    accessTokenEncrypted: row.accessTokenEncrypted,
    institutionId: row.institutionId,
    institutionName: row.institutionName,
    syncCursor: row.syncCursor,
    status: row.status,
    lastSyncedAt: row.lastSyncedAt,
  };
}

function mapAccount(row: {
  id: string;
  plaidItemId: string | null;
  plaidAccountId: string;
  name: string;
  officialName: string | null;
  mask: string | null;
  type: string;
  subtype: string | null;
  source: string;
  institutionName: string | null;
  balanceCents: number;
  includeInCash: boolean;
  excluded: boolean;
  lastSyncedAt: Date | null;
  plaidItem?: { institutionName: string | null } | null;
}): StoredAccount {
  return {
    id: row.id,
    plaidItemId: row.plaidItemId,
    plaidAccountId: row.plaidAccountId,
    name: row.name,
    officialName: row.officialName,
    mask: row.mask,
    type: row.type,
    subtype: row.subtype,
    source: row.source,
    balanceCents: row.balanceCents,
    includeInCash: row.includeInCash,
    excluded: row.excluded,
    lastSyncedAt: row.lastSyncedAt,
    institutionName: row.institutionName ?? row.plaidItem?.institutionName ?? null,
  };
}

function mapTx(row: {
  id: string;
  accountId: string;
  source: string;
  externalId: string;
  date: string;
  posted: boolean;
  name: string;
  merchantName: string | null;
  amountCents: number;
  category: string;
  excluded: boolean;
  obligationId: string | null;
  removed: boolean;
}): StoredTransaction {
  return {
    id: row.id,
    accountId: row.accountId,
    source: row.source,
    externalId: row.externalId,
    date: row.date,
    posted: row.posted,
    name: row.name,
    merchantName: row.merchantName,
    amountCents: row.amountCents,
    category: row.category,
    excluded: row.excluded,
    obligationId: row.obligationId,
    removed: row.removed,
  };
}

export function createPrismaStore(prisma: PrismaClient): FinanceStore {
  return {
    async listItems() {
      const rows = await prisma.plaidItem.findMany({ orderBy: { createdAt: "asc" } });
      return rows.map(mapItem);
    },

    async getItemById(id) {
      const row = await prisma.plaidItem.findUnique({ where: { id } });
      return row ? mapItem(row) : null;
    },

    async upsertItem(input: UpsertItemInput) {
      const row = await prisma.plaidItem.upsert({
        where: { plaidItemId: input.plaidItemId },
        create: {
          plaidItemId: input.plaidItemId,
          accessTokenEncrypted: input.accessTokenEncrypted,
          institutionId: input.institutionId,
          institutionName: input.institutionName,
        },
        update: {
          accessTokenEncrypted: input.accessTokenEncrypted,
          institutionId: input.institutionId,
          institutionName: input.institutionName,
          status: "active",
        },
      });
      return mapItem(row);
    },

    async updateItemCursor(id, cursor, lastSyncedAt) {
      await prisma.plaidItem.update({
        where: { id },
        data: { syncCursor: cursor, lastSyncedAt, status: "active" },
      });
    },

    async deleteItem(id) {
      await prisma.plaidItem.delete({ where: { id } });
    },

    async listAccounts() {
      const rows = await prisma.account.findMany({
        include: { plaidItem: true },
        orderBy: { name: "asc" },
      });
      return rows.map(mapAccount);
    },

    async getAccountByPlaidId(plaidAccountId) {
      const row = await prisma.account.findUnique({
        where: { plaidAccountId },
        include: { plaidItem: true },
      });
      return row ? mapAccount(row) : null;
    },

    async upsertAccount(input: UpsertAccountInput) {
      const existing = await prisma.account.findUnique({
        where: { plaidAccountId: input.plaidAccountId },
      });
      const row = existing
        ? await prisma.account.update({
            where: { plaidAccountId: input.plaidAccountId },
            data: {
              name: input.name,
              officialName: input.officialName,
              mask: input.mask,
              type: input.type,
              subtype: input.subtype,
              source: input.source ?? existing.source,
              institutionName: input.institutionName ?? existing.institutionName,
              balanceCents: input.balanceCents,
              lastSyncedAt: input.lastSyncedAt ?? new Date(),
            },
            include: { plaidItem: true },
          })
        : await prisma.account.create({
            data: {
              plaidItemId: input.plaidItemId,
              plaidAccountId: input.plaidAccountId,
              name: input.name,
              officialName: input.officialName,
              mask: input.mask,
              type: input.type,
              subtype: input.subtype,
              source: input.source ?? "plaid",
              institutionName: input.institutionName ?? null,
              balanceCents: input.balanceCents,
              includeInCash: input.type === "depository",
              excluded: false,
              lastSyncedAt: input.lastSyncedAt ?? new Date(),
            },
            include: { plaidItem: true },
          });
      return mapAccount(row);
    },

    async listTransactions(filter: TransactionFilter = {}) {
      const rows = await prisma.transaction.findMany({
        where: {
          removed: false,
          ...(filter.month ? { date: { startsWith: `${filter.month}-` } } : {}),
          ...(filter.from || filter.to
            ? { date: { gte: filter.from, lte: filter.to } }
            : {}),
          ...(filter.category ? { category: filter.category } : {}),
          ...(filter.pending === undefined ? {} : { posted: !filter.pending }),
          ...(filter.q
            ? {
                OR: [
                  { name: { contains: filter.q } },
                  { merchantName: { contains: filter.q } },
                ],
              }
            : {}),
        },
        orderBy: [{ date: "desc" }, { name: "asc" }],
      });
      return rows.map(mapTx);
    },

    async getTransactionByExternalId(externalId) {
      const row = await prisma.transaction.findUnique({ where: { externalId } });
      return row ? mapTx(row) : null;
    },

    async updateTransactionCategory(id, category) {
      await prisma.transaction.update({ where: { id }, data: { category } });
    },

    async upsertTransaction(input: UpsertTransactionInput) {
      const row = await prisma.transaction.upsert({
        where: { externalId: input.externalId },
        create: { ...input, removed: false },
        update: {
          accountId: input.accountId,
          date: input.date,
          posted: input.posted,
          name: input.name,
          merchantName: input.merchantName,
          amountCents: input.amountCents,
          category: input.category,
          removed: false,
        },
      });
      return mapTx(row);
    },

    async markRemovedByExternalId(externalId) {
      await prisma.transaction.updateMany({
        where: { externalId },
        data: { removed: true },
      });
    },

    async insertBalanceSnapshot(input: InsertBalanceSnapshotInput) {
      const row = await prisma.balanceSnapshot.create({ data: input });
      return mapSnapshot(row);
    },

    async listBalanceSnapshots() {
      const rows = await prisma.balanceSnapshot.findMany({
        orderBy: [{ asOfDate: "asc" }, { capturedAt: "asc" }],
      });
      return rows.map(mapSnapshot);
    },

    async listMerchantTags() {
      const rows = await prisma.merchantTag.findMany({ orderBy: { needle: "asc" } });
      return rows.map(mapTag);
    },

    async upsertMerchantTag(input: UpsertMerchantTagInput) {
      const row = await prisma.merchantTag.upsert({
        where: { needle: input.needle },
        create: { ...input, updatedAt: new Date() },
        update: {
          category: input.category,
          source: input.source,
          label: input.label,
        },
      });
      return mapTag(row);
    },

    async deleteMerchantTag(needle) {
      await prisma.merchantTag.deleteMany({ where: { needle } });
    },
  };
}

function mapTag(row: {
  id: string;
  needle: string;
  category: string;
  source: string;
  label: string;
}): StoredMerchantTag {
  return {
    id: row.id,
    needle: row.needle,
    category: row.category,
    source: row.source,
    label: row.label,
  };
}

function mapSnapshot(row: {
  id: string;
  capturedAt: Date;
  asOfDate: string;
  cashTotalCents: number;
  liquidNetWorthCents: number;
}): StoredBalanceSnapshot {
  return {
    id: row.id,
    capturedAt: row.capturedAt,
    asOfDate: row.asOfDate,
    cashTotalCents: row.cashTotalCents,
    liquidNetWorthCents: row.liquidNetWorthCents,
  };
}
