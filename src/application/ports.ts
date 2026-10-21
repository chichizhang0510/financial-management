export type PlaidAccountSnapshot = {
  plaidAccountId: string;
  name: string;
  officialName: string | null;
  mask: string | null;
  type: string;
  subtype: string | null;
  balanceCents: number;
};

export type PlaidTransactionSnapshot = {
  transactionId: string;
  plaidAccountId: string;
  date: string;
  pending: boolean;
  name: string;
  merchantName: string | null;
  amount: number;
  pfcPrimary: string | null;
  pfcDetailed: string | null;
};

export type PlaidSyncPage = {
  added: PlaidTransactionSnapshot[];
  modified: PlaidTransactionSnapshot[];
  removed: string[];
  nextCursor: string;
  hasMore: boolean;
};

export type PlaidItemSnapshot = {
  plaidItemId: string;
  institutionId: string | null;
  institutionName: string | null;
  accounts: PlaidAccountSnapshot[];
};

export interface PlaidPort {
  isConfigured(): boolean;
  environment(): string;
  createLinkToken(): Promise<string>;
  exchangePublicToken(publicToken: string): Promise<{ accessToken: string; plaidItemId: string }>;
  getItem(accessToken: string): Promise<PlaidItemSnapshot>;
  syncTransactions(accessToken: string, cursor: string | null): Promise<PlaidSyncPage>;
  refreshTransactions(accessToken: string): Promise<boolean>;
  listTransactionsRange(accessToken: string, startDate: string, endDate: string): Promise<PlaidTransactionSnapshot[]>;
  transactionsLastUpdate(accessToken: string): Promise<string | null>;
  removeItem(accessToken: string): Promise<void>;
}

export type StoredPlaidItem = {
  id: string;
  plaidItemId: string;
  accessTokenEncrypted: string;
  institutionId: string | null;
  institutionName: string | null;
  syncCursor: string | null;
  status: string;
  lastSyncedAt: Date | null;
};

export type StoredAccount = {
  id: string;
  plaidItemId: string | null;
  plaidAccountId: string;
  name: string;
  officialName: string | null;
  mask: string | null;
  type: string;
  subtype: string | null;
  source: string;
  balanceCents: number;
  includeInCash: boolean;
  excluded: boolean;
  lastSyncedAt: Date | null;
  institutionName: string | null;
};

export type StoredTransaction = {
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
};

export type UpsertItemInput = {
  plaidItemId: string;
  accessTokenEncrypted: string;
  institutionId: string | null;
  institutionName: string | null;
};

export type UpsertAccountInput = {
  plaidItemId: string | null;
  plaidAccountId: string;
  name: string;
  officialName: string | null;
  mask: string | null;
  type: string;
  subtype: string | null;
  source?: string;
  institutionName?: string | null;
  balanceCents: number;
  lastSyncedAt?: Date | null;
};

export type UpsertTransactionInput = {
  accountId: string;
  source: string;
  externalId: string;
  date: string;
  posted: boolean;
  name: string;
  merchantName: string | null;
  amountCents: number;
  category: string;
};

export type TransactionFilter = {
  month?: string;
  from?: string;
  to?: string;
  category?: string;
  q?: string;
  pending?: boolean;
};

export type StoredBalanceSnapshot = {
  id: string;
  capturedAt: Date;
  asOfDate: string;
  cashTotalCents: number;
  liquidNetWorthCents: number;
};

export type InsertBalanceSnapshotInput = {
  capturedAt: Date;
  asOfDate: string;
  cashTotalCents: number;
  liquidNetWorthCents: number;
};

export type StoredMerchantTag = {
  id: string;
  needle: string;
  category: string;
  source: string;
  label: string;
};

export type UpsertMerchantTagInput = {
  needle: string;
  category: string;
  source: "agent" | "user";
  label: string;
};

export interface FinanceStore {
  listItems(): Promise<StoredPlaidItem[]>;
  getItemById(id: string): Promise<StoredPlaidItem | null>;
  upsertItem(input: UpsertItemInput): Promise<StoredPlaidItem>;
  updateItemCursor(id: string, cursor: string | null, lastSyncedAt: Date): Promise<void>;
  deleteItem(id: string): Promise<void>;
  listAccounts(): Promise<StoredAccount[]>;
  getAccountByPlaidId(plaidAccountId: string): Promise<StoredAccount | null>;
  upsertAccount(input: UpsertAccountInput): Promise<StoredAccount>;
  listTransactions(filter?: TransactionFilter): Promise<StoredTransaction[]>;
  getTransactionByExternalId(externalId: string): Promise<StoredTransaction | null>;
  upsertTransaction(input: UpsertTransactionInput): Promise<StoredTransaction>;
  updateTransactionCategory(id: string, category: string): Promise<void>;
  markRemovedByExternalId(externalId: string): Promise<void>;
  insertBalanceSnapshot(input: InsertBalanceSnapshotInput): Promise<StoredBalanceSnapshot>;
  listBalanceSnapshots(): Promise<StoredBalanceSnapshot[]>;
  listMerchantTags(): Promise<StoredMerchantTag[]>;
  upsertMerchantTag(input: UpsertMerchantTagInput): Promise<StoredMerchantTag>;
  deleteMerchantTag(needle: string): Promise<void>;
}
