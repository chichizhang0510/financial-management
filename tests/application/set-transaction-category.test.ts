import { describe, expect, it } from "vitest";
import { createApp } from "@/application/app";
import { reclassifyStoredTransactions } from "@/application/panel";
import { createFakePlaid, createMemoryStore } from "./helpers";

describe("setTransactionCategory", () => {
  it("pins a merchant tag and applies it to the same merchant", async () => {
    const store = createMemoryStore();
    const app = createApp({
      store,
      plaid: createFakePlaid(),
      encrypt: (value) => value,
      decrypt: (value) => value,
    });

    await store.upsertAccount({
      plaidItemId: null,
      plaidAccountId: "acct-tag",
      name: "Checking",
      officialName: null,
      mask: "0000",
      type: "depository",
      subtype: "checking",
      balanceCents: 1,
    });
    const account = (await store.listAccounts())[0]!;
    await store.upsertTransaction({
      accountId: account.id,
      source: "plaid",
      externalId: "a",
      date: "2026-08-01",
      posted: true,
      name: "CHENGDU MEMORY",
      merchantName: null,
      amountCents: 2400,
      category: "other",
    });
    await store.upsertTransaction({
      accountId: account.id,
      source: "plaid",
      externalId: "b",
      date: "2026-08-02",
      posted: true,
      name: "CHENGDU MEMORY CAPITOL HILL",
      merchantName: null,
      amountCents: 1800,
      category: "other",
    });

    // Rows inserted directly skip ingest, so apply rules the way sync does.
    await reclassifyStoredTransactions(store);
    const listed = await app.listTransactions({ month: "2026-08" });
    expect(listed.transactions.every((tx) => tx.category === "dining")).toBe(true);

    const target = listed.transactions.find((tx) => tx.name.includes("CAPITOL")) ?? listed.transactions[1];
    await app.setTransactionCategory(target!.id, "shopping");

    const again = await store.listTransactions({ month: "2026-08" });
    expect(again.every((tx) => tx.category === "shopping")).toBe(true);
    expect((await store.listMerchantTags()).some((tag) => tag.source === "user" && tag.category === "shopping")).toBe(
      true,
    );
  });
});
