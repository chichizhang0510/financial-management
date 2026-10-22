-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN "categorySource" TEXT NOT NULL DEFAULT 'rule';
ALTER TABLE "Transaction" ADD COLUMN "categoryConfidenceMilli" INTEGER;
ALTER TABLE "Transaction" ADD COLUMN "categoryReason" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "categoryConfirmed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Transaction" ADD COLUMN "reviewFlag" TEXT;

-- CreateTable
CREATE TABLE "ClassificationAudit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "transactionId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "confidenceMilli" INTEGER,
    "reason" TEXT,
    "reviewFlag" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClassificationAudit_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ClassificationAudit_transactionId_createdAt_idx" ON "ClassificationAudit"("transactionId", "createdAt");
