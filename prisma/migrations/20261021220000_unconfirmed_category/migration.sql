-- Keep the model's proposal and evidence next to the applied category.
ALTER TABLE "Transaction" ADD COLUMN "suggestedCategory" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "categoryEvidence" TEXT;

-- Audit rows record what changed, from what, and which model/prompt decided.
ALTER TABLE "ClassificationAudit" ADD COLUMN "previousCategory" TEXT;
ALTER TABLE "ClassificationAudit" ADD COLUMN "suggestedCategory" TEXT;
ALTER TABLE "ClassificationAudit" ADD COLUMN "evidence" TEXT;
ALTER TABLE "ClassificationAudit" ADD COLUMN "model" TEXT;
ALTER TABLE "ClassificationAudit" ADD COLUMN "promptVersion" TEXT;

-- Moving old unmatched "other" rows into "unconfirmed" is done in application code
-- (reclassifyStoredTransactions), so it also runs on databases managed with `prisma db push`.
