import { describe, expect, it } from "vitest";
import { createApp } from "@/application/app";
import { createFakePlaid, createMemoryStore } from "./helpers";

const CHECKING = `Date,Description,Amount,Running Bal.
08/12/2026,SAFEWAY STORE 3142,-47.82,"1,000.00"
08/10/2026,PAYROLL DIRECT DEP,"3,200.00","1,047.82"
`;

const CARD = `Posted Date,Reference Number,Payee,Address,Amount
08/11/2026,1,H MART SEATTLE,SEATTLE WA,-62.40
`;

function appWithStore() {
  const store = createMemoryStore();
  const app = createApp({
    store,
    plaid: createFakePlaid(),
    encrypt: (value) => value,
    decrypt: (value) => value,
  });
  return { store, app };
}

describe("importCsv", () => {
  it("imports several BoA files in one call and inverts bank signs", async () => {
    const { store, app } = appWithStore();
    const result = await app.importCsv([
      { filename: "Checking.csv", text: CHECKING },
      { filename: "CreditCard.csv", text: CARD },
    ]);

    expect(result.imported).toBe(3);
    expect(result.files).toHaveLength(2);
    const txs = await store.listTransactions();
    expect(txs.find((tx) => tx.name.includes("SAFEWAY"))?.amountCents).toBe(4782);
    expect(txs.find((tx) => tx.name.includes("SAFEWAY"))?.category).toBe("groceries");
    expect(txs.find((tx) => tx.name.includes("PAYROLL"))?.amountCents).toBe(-320000);
    expect(txs.find((tx) => tx.name.includes("H MART"))?.category).toBe("groceries");
    const dash = await app.getDashboard("2026-08");
    expect(dash.connected).toBe(true);
    expect(dash.stats.spent_cents).toBe(4782 + 6240);
    expect(dash.stats.cash_total_cents).toBe(100000);
  });

  it("skips duplicates on a second import of the same file", async () => {
    const { store, app } = appWithStore();
    await app.importCsv([{ filename: "Checking.csv", text: CHECKING }]);
    const second = await app.importCsv([{ filename: "Checking.csv", text: CHECKING }]);
    expect(second.imported).toBe(0);
    expect(second.skipped_duplicate).toBe(2);
    expect(await store.listTransactions()).toHaveLength(2);
  });
});
