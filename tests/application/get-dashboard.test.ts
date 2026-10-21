import { describe, expect, it } from "vitest";
import { createApp } from "@/application/app";
import { createFakePlaid, createMemoryStore } from "./helpers";

describe("getDashboard", () => {
  it("returns a Phase 1 data panel from synced accounts and spend", async () => {
    const store = createMemoryStore();
    const app = createApp({
      store,
      plaid: createFakePlaid(),
      encrypt: (value) => value,
      decrypt: (value) => value,
    });

    await app.exchangePublicToken("public-sandbox-test");
    await app.syncTransactions();
    const dash = await app.getDashboard("2026-08");

    expect(dash.connected).toBe(true);
    expect(dash.stats.cash_total_cents).toBe(110000);
    expect(dash.stats.spent_cents).toBe(4782);
    expect(dash.spend_by_category).toEqual([{ category: "groceries", spent_cents: 4782 }]);
    expect(dash.stats.total_cap_cents).toBeNull();
    expect(dash.envelopes).toEqual([]);
    expect(dash.alerts.every((alert) => alert.id !== "missing_budget")).toBe(true);
  });

  it("asks to connect a bank when nothing is linked", async () => {
    const app = createApp({
      store: createMemoryStore(),
      plaid: createFakePlaid(),
      encrypt: (value) => value,
      decrypt: (value) => value,
    });
    const dash = await app.getDashboard("2026-08");
    expect(dash.connected).toBe(false);
    expect(dash.alerts[0]?.id).toBe("no_bank");
  });
});
