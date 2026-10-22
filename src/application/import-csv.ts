import { createHash } from "node:crypto";
import { parseBoaCsv } from "@/adapters/csv/parse";
import { ingestTransactions, type IncomingTransaction } from "./classify-incoming";
import { ValidationError } from "./errors";
import { loadMerchantTags } from "./panel";
import type { FinanceStore } from "./ports";

export type CsvImportFile = {
  filename: string;
  text: string;
};

export type CsvImportReport = {
  filename: string;
  account_name: string | null;
  imported: number;
  skipped_duplicate: number;
  failed: Array<{ line: number; error: string }>;
};

export function importCsv(store: FinanceStore) {
  return async function run(files: CsvImportFile[]) {
    if (files.length === 0) {
      throw new ValidationError("csv_empty", "Choose at least one CSV file.");
    }

    const reports: CsvImportReport[] = [];
    for (const file of files) {
      reports.push(await importOne(store, file));
    }

    return {
      imported: reports.reduce((sum, row) => sum + row.imported, 0),
      skipped_duplicate: reports.reduce((sum, row) => sum + row.skipped_duplicate, 0),
      failed: reports.flatMap((row) =>
        row.failed.map((item) => ({ file: row.filename, line: item.line, error: item.error })),
      ),
      files: reports,
    };
  };
}

async function importOne(store: FinanceStore, file: CsvImportFile): Promise<CsvImportReport> {
  const filename = file.filename || "download.csv";
  try {
    const tags = await loadMerchantTags(store);
    const parsed = parseBoaCsv(file.text);
    const kind = /credit|card/i.test(filename) ? "credit" : parsed.kind;
    const accountKey = `csv:${slugFilename(filename)}`;
    const existing = await store.getAccountByPlaidId(accountKey);
    const type = kind === "credit" ? "credit" : "depository";
    const account = await store.upsertAccount({
      plaidItemId: existing?.plaidItemId ?? null,
      plaidAccountId: accountKey,
      name: existing?.name ?? prettyFilename(filename),
      officialName: existing?.officialName ?? null,
      mask: parsed.mask ?? existing?.mask ?? null,
      type,
      subtype: kind === "credit" ? "credit card" : "checking",
      source: "csv",
      institutionName: existing?.institutionName ?? "Bank of America",
      balanceCents: parsed.endingBalanceCents ?? existing?.balanceCents ?? 0,
      lastSyncedAt: new Date(),
    });

    let skipped = 0;
    const failed = [...parsed.failed];
    const incoming: IncomingTransaction[] = [];
    for (const row of parsed.rows) {
      const amountCents = -row.amountBankCents;
      const externalId = csvExternalId(accountKey, row.date, row.name, amountCents);
      const already = await store.getTransactionByExternalId(externalId);
      if (already) {
        skipped += 1;
        continue;
      }
      incoming.push({
        accountId: account.id,
        source: "csv",
        externalId,
        date: row.date,
        posted: true,
        name: row.name,
        merchantName: null,
        amountCents,
      });
    }
    const ingested = await ingestTransactions(store)(incoming, tags);
    const imported = ingested.created;

    return {
      filename,
      account_name: account.name,
      imported,
      skipped_duplicate: skipped,
      failed,
    };
  } catch (err) {
    return {
      filename,
      account_name: null,
      imported: 0,
      skipped_duplicate: 0,
      failed: [{ line: 1, error: err instanceof Error ? err.message : "csv_unreadable" }],
    };
  }
}

function csvExternalId(accountKey: string, date: string, name: string, amountCents: number): string {
  return createHash("sha256").update(`csv|${accountKey}|${date}|${name}|${amountCents}`).digest("hex");
}

function slugFilename(name: string): string {
  const stem = name.replace(/\.[^.]+$/, "").toLowerCase();
  return stem.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "account";
}

function prettyFilename(name: string): string {
  const stem = name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  return stem || "CSV account";
}
