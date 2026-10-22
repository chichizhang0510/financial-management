import type { PrismaClient } from "@prisma/client";
import type {
  FinanceStore,
  InsertBalanceSnapshotInput,
  AppendClassificationAuditInput,
  CategoryUpdate,
  StoredAccount,
  StoredBalanceSnapshot,
  StoredClassificationAudit,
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
  categorySource: string;
  categoryConfidenceMilli: number | null;
  categoryReason: string | null;
  categoryConfirmed: boolean;
  reviewFlag: string | null;
  suggestedCategory: string | null;
  categoryEvidence: string | null;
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
    categorySource: asCategorySource(row.categorySource),
    categoryConfidenceMilli: row.categoryConfidenceMilli,
    categoryReason: row.categoryReason,
    categoryConfirmed: row.categoryConfirmed,
    reviewFlag: asReviewFlag(row.reviewFlag),
    suggestedCategory: row.suggestedCategory,
    categoryEvidence: parseEvidence(row.categoryEvidence),
  };
}

function parseEvidence(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function serializeEvidence(value: string[] | undefined | null): string | null {
  return value && value.length > 0 ? JSON.stringify(value.slice(0, 6)) : null;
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

    async updateTransactionCategory(id, category, patch?: CategoryUpdate) {
      const existing = await prisma.transaction.findUnique({ where: { id } });
      if (!existing || (existing.categoryConfirmed && !patch?.confirm)) return;
      await prisma.transaction.update({
        where: { id },
        data: patch?.confirm
          ? {
              // A human decision replaces the AI's: clear its proposal so the row never
              // shows a category and an AI reason that disagree. History stays in the audit.
              category,
              categoryConfirmed: true,
              categorySource: "human",
              categoryConfidenceMilli: null,
              categoryReason: null,
              reviewFlag: null,
              suggestedCategory: null,
              categoryEvidence: null,
            }
          : {
              category,
              ...(patch?.source ? { categorySource: patch.source } : {}),
              ...(patch && "confidenceMilli" in patch ? { categoryConfidenceMilli: patch.confidenceMilli ?? null } : {}),
              ...(patch && "reason" in patch ? { categoryReason: patch.reason ?? null } : {}),
              ...(patch && "reviewFlag" in patch ? { reviewFlag: patch.reviewFlag ?? null } : {}),
              ...(patch && "suggestedCategory" in patch ? { suggestedCategory: patch.suggestedCategory ?? null } : {}),
              ...(patch && "evidence" in patch ? { categoryEvidence: serializeEvidence(patch.evidence) } : {}),
            },
      });
    },

    async upsertTransaction(input: UpsertTransactionInput) {
      const existing = await prisma.transaction.findUnique({ where: { externalId: input.externalId } });
      if (existing) {
        const row = await prisma.transaction.update({
          where: { externalId: input.externalId },
          data: {
            accountId: input.accountId,
            date: input.date,
            posted: input.posted,
            name: input.name,
            merchantName: input.merchantName,
            amountCents: input.amountCents,
            removed: false,
          },
        });
        return mapTx(row);
      }
      const row = await prisma.transaction.create({
        data: {
          accountId: input.accountId,
          source: input.source,
          externalId: input.externalId,
          date: input.date,
          posted: input.posted,
          name: input.name,
          merchantName: input.merchantName,
          amountCents: input.amountCents,
          category: input.category,
          removed: false,
          categorySource: input.categorySource ?? "rule",
          categoryConfidenceMilli: input.categoryConfidenceMilli ?? null,
          categoryReason: input.categoryReason ?? null,
          categoryConfirmed: input.categoryConfirmed ?? false,
          reviewFlag: input.reviewFlag ?? null,
          suggestedCategory: input.suggestedCategory ?? null,
          categoryEvidence: serializeEvidence(input.categoryEvidence),
        },
      });
      return mapTx(row);
    },

    async appendClassificationAudit(input: AppendClassificationAuditInput) {
      const row = await prisma.classificationAudit.create({
        data: {
          transactionId: input.transactionId,
          action: input.action,
          source: input.source,
          category: input.category,
          previousCategory: input.previousCategory ?? null,
          suggestedCategory: input.suggestedCategory ?? null,
          confidenceMilli: input.confidenceMilli,
          reason: input.reason,
          evidence: serializeEvidence(input.evidence),
          reviewFlag: input.reviewFlag,
          model: input.model ?? null,
          promptVersion: input.promptVersion ?? null,
        },
      });
      return mapAudit(row);
    },

    async listClassificationAudits(transactionId) {
      const rows = await prisma.classificationAudit.findMany({
        where: transactionId ? { transactionId } : {},
        orderBy: { createdAt: "asc" },
      });
      return rows.map(mapAudit);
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

function asCategorySource(value: string): StoredTransaction["categorySource"] {
  if (value === "model" || value === "human" || value === "undetermined") return value;
  return "rule";
}

function asReviewFlag(value: string | null): StoredTransaction["reviewFlag"] {
  if (value === "low_confidence" || value === "invalid_model_output" || value === "undetermined") return value;
  return null;
}

function mapAudit(row: {
  id: string;
  transactionId: string;
  action: string;
  source: string;
  category: string;
  previousCategory: string | null;
  suggestedCategory: string | null;
  confidenceMilli: number | null;
  reason: string | null;
  evidence: string | null;
  reviewFlag: string | null;
  model: string | null;
  promptVersion: string | null;
  createdAt: Date;
}): StoredClassificationAudit {
  return {
    id: row.id,
    transactionId: row.transactionId,
    action: row.action as StoredClassificationAudit["action"],
    source: asCategorySource(row.source),
    category: row.category,
    previousCategory: row.previousCategory,
    suggestedCategory: row.suggestedCategory,
    confidenceMilli: row.confidenceMilli,
    reason: row.reason,
    evidence: parseEvidence(row.evidence),
    reviewFlag: asReviewFlag(row.reviewFlag),
    model: row.model,
    promptVersion: row.promptVersion,
    createdAt: row.createdAt,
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
