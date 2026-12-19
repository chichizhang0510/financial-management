-- owner: finance
-- Account and transaction tables used by receipt cash and link checks.
-- CREATE IF NOT EXISTS does not alter a table that already exists.

CREATE TABLE IF NOT EXISTS "finance_accounts" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "plaidItemId" TEXT,
  "plaidAccountId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "officialName" TEXT,
  "mask" TEXT,
  "type" TEXT NOT NULL,
  "subtype" TEXT,
  "source" TEXT NOT NULL DEFAULT 'plaid',
  "institutionName" TEXT,
  "balanceCents" INTEGER NOT NULL DEFAULT 0,
  "includeInCash" INTEGER NOT NULL DEFAULT 0,
  "excluded" INTEGER NOT NULL DEFAULT 0,
  "lastSyncedAt" TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS "finance_accounts_plaidAccountId_key" ON "finance_accounts"("plaidAccountId");

CREATE TABLE IF NOT EXISTS "finance_transactions" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountId" TEXT NOT NULL REFERENCES "finance_accounts"("id"),
  "source" TEXT NOT NULL DEFAULT 'plaid',
  "externalId" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "posted" INTEGER NOT NULL DEFAULT 1,
  "name" TEXT NOT NULL,
  "merchantName" TEXT,
  "amountCents" INTEGER NOT NULL,
  "category" TEXT NOT NULL,
  "excluded" INTEGER NOT NULL DEFAULT 0,
  "obligationId" TEXT,
  "removed" INTEGER NOT NULL DEFAULT 0,
  "categorySource" TEXT NOT NULL DEFAULT 'rule',
  "categoryConfidenceMilli" INTEGER,
  "categoryReason" TEXT,
  "categoryConfirmed" INTEGER NOT NULL DEFAULT 0,
  "reviewFlag" TEXT,
  "categoryEvidence" TEXT,
  "suggestedCategory" TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS "finance_transactions_externalId_key" ON "finance_transactions"("externalId");
