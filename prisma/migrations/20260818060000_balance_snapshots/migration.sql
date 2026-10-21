-- CreateTable
CREATE TABLE "BalanceSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "capturedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "asOfDate" TEXT NOT NULL,
    "cashTotalCents" INTEGER NOT NULL,
    "liquidNetWorthCents" INTEGER NOT NULL
);

-- CreateIndex
CREATE INDEX "BalanceSnapshot_asOfDate_idx" ON "BalanceSnapshot"("asOfDate");

-- CreateIndex
CREATE INDEX "BalanceSnapshot_capturedAt_idx" ON "BalanceSnapshot"("capturedAt");
