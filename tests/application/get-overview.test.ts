import { describe, expect, it } from "vitest";
import { createApp } from "@/application/app";
import { createFakePlaid, createMemoryStore } from "./helpers";

describe("getOverview", () => {
  it("returns cash, a sync snapshot, and accumulating runway", async () => {
    const store = createMemoryStore();
    const app = createApp({
      store,
      plaid: createFakePlaid(),
      encrypt: (value) => value,
      decrypt: (value) => value,
    });

    await app.exchangePublicToken("public-sandbox-test");
    await app.syncTransactions();
    const overview = await app.getOverview();

    expect(overview.connected).toBe(true);
    expect(overview.stats.cash_total_cents).toBe(110000);
    expect(overview.stats.liquid_net_worth_cents).toBe(110000);
    expect(overview.net_worth_series).toHaveLength(1);
    expect(overview.runway.status).toBe("accumulating");
    expect(overview.accounts.cash).toHaveLength(1);
    expect(await store.listBalanceSnapshots()).toHaveLength(1);
  });
});
