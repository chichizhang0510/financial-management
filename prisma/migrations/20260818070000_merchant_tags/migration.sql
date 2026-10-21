-- CreateTable
CREATE TABLE "MerchantTag" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "needle" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "MerchantTag_needle_key" ON "MerchantTag"("needle");
