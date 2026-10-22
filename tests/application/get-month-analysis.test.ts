import { describe, expect, it } from "vitest";
import { createApp } from "@/application/app";
import { createFakePlaid, createMemoryStore } from "./helpers";

describe("getMonthAnalysis", () => {
  it("sums living spend and keeps pending off the headline", async () => {
    const store = createMemoryStore();
    const app = createApp({
      store,
      plaid: createFakePlaid(),
      encrypt: (value) => value,
      decrypt: (value) => value,
    });

    await app.exchangePublicToken("public-sandbox-test");
    await app.syncTransactions();
    const view = await app.getMonthAnalysis({ range: "this_month", month: "2026-08" });

    expect(view.stats.spent_cents).toBe(4782);
    expect(view.spend_by_category).toEqual([
      { category: "groceries", spent_cents: 4782, prior_cents: 0, delta_cents: 4782 },
    ]);
    expect(view.merchants).toEqual([{ name: "Safeway", spent_cents: 4782 }]);
    expect(view.spend_by_account).toEqual([
      expect.objectContaining({ name: "Plaid Checking", subtype: "checking", spent_cents: 4782 }),
    ]);
    expect(view.stats.fees_cents).toBe(0);
    expect(view.anomalies.length).toBeLessThanOrEqual(5);
    expect(view.spend_series.dates[0]).toBe("2026-08-01");
    expect(view.spend_series.prior_cumulative_spent_cents).toHaveLength(view.spend_series.dates.length);
    expect(view.pending_transactions).toEqual([]);
  });
});
