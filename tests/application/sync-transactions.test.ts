import { describe, expect, it } from "vitest";
import { createApp } from "@/application/app";
import { createFakePlaid, createMemoryStore } from "./helpers";

describe("syncTransactions", () => {
  it("upserts Plaid pages and does not duplicate on a second sync", async () => {
    const store = createMemoryStore();
    const app = createApp({
      store,
      plaid: createFakePlaid(),
      encrypt: (value) => `enc:${value}`,
      decrypt: (value) => value.replace(/^enc:/, ""),
    });

    await app.exchangePublicToken("public-sandbox-test");
    const first = await app.syncTransactions();
    expect(first.items[0]?.added).toBe(2);

    const listed = await store.listTransactions();
    expect(listed).toHaveLength(2);
    expect(listed.find((tx) => tx.externalId === "tx-1")?.amountCents).toBe(4782);
    expect(listed.find((tx) => tx.externalId === "tx-1")?.category).toBe("groceries");
    expect(listed.find((tx) => tx.externalId === "tx-2")?.category).toBe("income");

    const second = await app.syncTransactions();
    expect(second.items[0]?.added).toBe(2);
    expect(await store.listTransactions()).toHaveLength(2);
  });

  it("soft-deletes removed Plaid transactions", async () => {
    const store = createMemoryStore();
    const app = createApp({
      store,
      plaid: createFakePlaid({
        pages: [
          {
            added: [
              {
                transactionId: "tx-gone",
                date: "2026-08-01",
                name: "TEMP",
                amount: 12,
                pfcPrimary: "GENERAL_MERCHANDISE",
              },
            ],
            removed: ["tx-gone"],
            nextCursor: "cursor-end",
            hasMore: false,
          },
        ],
      }),
      encrypt: (value) => value,
      decrypt: (value) => value,
    });

    await app.exchangePublicToken("public-sandbox-test");
    await app.syncTransactions();
    expect(await store.listTransactions()).toHaveLength(0);
  });
});
