-- Move Finance tables onto the LifeOS table prefix.
-- SQLite rewrites foreign-key references when a table is renamed.
ALTER TABLE "PlaidItem" RENAME TO "finance_plaid_items";
ALTER TABLE "Account" RENAME TO "finance_accounts";
ALTER TABLE "Transaction" RENAME TO "finance_transactions";
ALTER TABLE "ClassificationAudit" RENAME TO "finance_classification_audits";
ALTER TABLE "MerchantTag" RENAME TO "finance_merchant_tags";
ALTER TABLE "BalanceSnapshot" RENAME TO "finance_balance_snapshots";
