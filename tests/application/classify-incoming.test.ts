import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "@/application/app";
import { autoClassifyUnconfirmed, ingestTransactions } from "@/application/classify-incoming";
import { reclassifyStoredTransactions } from "@/application/panel";
import type { FinanceStore } from "@/application/ports";
import { createFakePlaid, createMemoryStore } from "./helpers";

const originalCoreUrl = process.env.LIFEOS_CORE_URL;

afterEach(() => {
  if (originalCoreUrl === undefined) delete process.env.LIFEOS_CORE_URL;
  else process.env.LIFEOS_CORE_URL = originalCoreUrl;
  vi.unstubAllGlobals();
});

async function checking(store: FinanceStore) {
  await store.upsertAccount({
    plaidItemId: null,
    plaidAccountId: "acct-in",
    name: "Checking",
    officialName: null,
    mask: "0000",
    type: "depository",
    subtype: "checking",
    balanceCents: 100,
  });
  return (await store.listAccounts())[0]!;
}

function incoming(accountId: string, externalId: string, name: string) {
  return {
    accountId,
    source: "plaid",
    externalId,
    date: "2026-08-12",
    posted: true,
    name,
    merchantName: null,
    amountCents: 1200,
  };
}

describe("incoming classification", () => {
  it("applies an exact merchant rule and does not call the model", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    process.env.LIFEOS_CORE_URL = "http://core.test";
    const store = createMemoryStore();
    const account = await checking(store);

    await ingestTransactions(store)([incoming(account.id, "safe", "SAFEWAY STORE 12")], []);

    const tx = await store.getTransactionByExternalId("safe");
    expect(tx?.category).toBe("groceries");
    expect(tx?.categorySource).toBe("rule");
    expect(tx?.reviewFlag).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    const audits = await store.listClassificationAudits(tx?.id);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ action: "rule", source: "rule", category: "groceries" });
  });

  it("calls the model once per batch and records applied and uncertain results", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        suggestions: [
          {
            transaction_id: "widget",
            category: "shopping",
            confidence: 0.91,
            reason: `  ${"widget ".repeat(80)}`,
          },
          { transaction_id: "maybe", category: "medical", confidence: 0.4, reason: "not sure", evidence: ["lookup: clinic?"] },
          { transaction_id: "bad", category: "nope", confidence: 2, reason: "bad" },
        ],
        model: "qwen3:14b",
        prompt_version: "test-1",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    process.env.LIFEOS_CORE_URL = "http://core.test";
    const store = createMemoryStore();
    const account = await checking(store);

    await ingestTransactions(store)(
      [
        incoming(account.id, "safe", "SAFEWAY STORE 12"),
        incoming(account.id, "widget", "ACME WIDGET"),
        incoming(account.id, "maybe", "ACME MAYBE"),
        incoming(account.id, "bad", "ACME BAD"),
      ],
      [],
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as { transactions: Array<{ id: string }> };
    expect(body.transactions.map((tx) => tx.id).sort()).toEqual(["bad", "maybe", "widget"]);

    const widget = await store.getTransactionByExternalId("widget");
    expect(widget).toMatchObject({
      category: "shopping",
      categorySource: "model",
      categoryConfidenceMilli: 910,
      reviewFlag: null,
    });
    expect(widget?.categoryReason?.length).toBe(280);

    expect(body).toMatchObject({ allowed_categories: expect.not.arrayContaining(["unconfirmed"]) });

    const maybe = await store.getTransactionByExternalId("maybe");
    expect(maybe).toMatchObject({
      category: "unconfirmed",
      categorySource: "undetermined",
      reviewFlag: "low_confidence",
      categoryReason: "not sure",
      suggestedCategory: "medical",
      categoryEvidence: ["lookup: clinic?"],
    });

    const bad = await store.getTransactionByExternalId("bad");
    expect(bad).toMatchObject({
      category: "unconfirmed",
      reviewFlag: "invalid_model_output",
    });
    const audits = await store.listClassificationAudits();
    expect(audits).toHaveLength(4);
    expect(audits.find((row) => row.transactionId === widget?.id)).toMatchObject({
      action: "model_applied",
      model: "qwen3:14b",
      promptVersion: "test-1",
      previousCategory: null,
    });
    expect(audits.find((row) => row.transactionId === maybe?.id)).toMatchObject({
      action: "model_unsure",
      suggestedCategory: "medical",
    });
  });

  it("does not classify an existing transaction again", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        suggestions: [{ transaction_id: "widget", category: "shopping", confidence: 0.95, reason: "store" }],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    process.env.LIFEOS_CORE_URL = "http://core.test";
    const store = createMemoryStore();
    const account = await checking(store);
    const row = incoming(account.id, "widget", "ACME WIDGET");
    await ingestTransactions(store)([row], []);

    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        suggestions: [{ transaction_id: "widget", category: "dining", confidence: 0.99, reason: "later" }],
      }),
    });
    await ingestTransactions(store)([{ ...row, amountCents: 3400 }], []);

    const tx = await store.getTransactionByExternalId("widget");
    expect(tx?.category).toBe("shopping");
    expect(tx?.amountCents).toBe(3400);
    expect(await store.listClassificationAudits(tx?.id)).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps a manual category when rules and a later import run again", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          suggestions: [{ transaction_id: "widget", category: "shopping", confidence: 0.95, reason: "store" }],
        }),
      }),
    );
    process.env.LIFEOS_CORE_URL = "http://core.test";
    const store = createMemoryStore();
    const app = createApp({
      store,
      plaid: createFakePlaid(),
      encrypt: (value) => value,
      decrypt: (value) => value,
    });
    const account = await checking(store);
    await ingestTransactions(store)([incoming(account.id, "widget", "ACME WIDGET")], []);
    const created = await store.getTransactionByExternalId("widget");
    await app.setTransactionCategory(created!.id, "education");
    await ingestTransactions(store)([incoming(account.id, "widget", "ACME WIDGET")], []);
    await reclassifyStoredTransactions(store);

    const tx = await store.getTransactionByExternalId("widget");
    expect(tx?.category).toBe("education");
    expect(tx?.categoryConfirmed).toBe(true);
    expect((await store.listClassificationAudits(tx?.id)).map((row) => row.action)).toEqual([
      "model_applied",
      "human_merchant_rule",
    ]);
  });

  it("does not let rules rewrite a human-confirmed category", async () => {
    const store = createMemoryStore();
    const account = await checking(store);
    await store.upsertTransaction({
      ...incoming(account.id, "safe", "SAFEWAY STORE 12"),
      category: "medical",
      categorySource: "human",
      categoryConfirmed: true,
    });
    await reclassifyStoredTransactions(store);
    expect((await store.getTransactionByExternalId("safe"))?.category).toBe("medical");
  });

  it("still syncs when the model is down", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    process.env.LIFEOS_CORE_URL = "http://core.test";
    const store = createMemoryStore();
    const app = createApp({
      store,
      plaid: createFakePlaid({
        pages: [
          {
            added: [
              { transactionId: "safe", date: "2026-08-12", name: "SAFEWAY", amount: 10 },
              { transactionId: "widget", date: "2026-08-12", name: "ACME WIDGET", amount: 8 },
            ],
            nextCursor: "cursor-end",
            hasMore: false,
          },
        ],
      }),
      encrypt: (value) => value,
      decrypt: (value) => value,
    });

    await app.exchangePublicToken("public");
    await expect(app.syncTransactions()).resolves.toMatchObject({ items: [{ added: 2 }] });
    expect((await store.getTransactionByExternalId("safe"))?.category).toBe("groceries");
    const widget = await store.getTransactionByExternalId("widget");
    expect(widget).toMatchObject({ category: "unconfirmed", reviewFlag: "undetermined", categoryReason: null });
  });

  it("retries rows that never got a model answer, and leaves answered ones alone", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    process.env.LIFEOS_CORE_URL = "http://core.test";
    const store = createMemoryStore();
    const account = await checking(store);
    await ingestTransactions(store)([incoming(account.id, "widget", "ACME WIDGET")], []);
    await store.upsertTransaction({
      ...incoming(account.id, "answered", "ACME ANSWERED"),
      category: "unconfirmed",
      categorySource: "undetermined",
      categoryReason: "model unsure",
      reviewFlag: "undetermined",
    });

    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const ids = (JSON.parse(String(init.body)) as { transactions: Array<{ id: string }> }).transactions.map(
        (tx) => tx.id,
      );
      return {
        ok: true,
        json: async () => ({
          model: "qwen3:14b",
          prompt_version: "test-2",
          suggestions: ids.map((id) => ({ transaction_id: id, category: "shopping", confidence: 0.9, reason: "store" })),
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    const widget = await store.getTransactionByExternalId("widget");
    const result = await autoClassifyUnconfirmed(store)();

    expect(result).toMatchObject({ checked: 1, applied: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await store.getTransactionByExternalId("widget")).toMatchObject({ category: "shopping", categorySource: "model" });
    expect((await store.getTransactionByExternalId("answered"))?.category).toBe("unconfirmed");
    const audits = await store.listClassificationAudits(widget?.id);
    expect(audits.at(-1)).toMatchObject({ action: "model_applied", previousCategory: "unconfirmed", promptVersion: "test-2" });
  });

  it("asks the model in small batches and saves each batch even if a later one fails", async () => {
    process.env.LIFEOS_CORE_URL = "http://core.test";
    const store = createMemoryStore();
    const account = await checking(store);
    for (let i = 0; i < 7; i += 1) {
      await store.upsertTransaction({
        ...incoming(account.id, `u${i}`, `ACME SHOP ${String.fromCharCode(65 + i)}`),
        category: "unconfirmed",
        categorySource: "undetermined",
        reviewFlag: "undetermined",
      });
    }
    let call = 0;
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      call += 1;
      if (call === 2) throw new Error("timeout");
      const ids = (JSON.parse(String(init.body)) as { transactions: Array<{ id: string }> }).transactions.map((tx) => tx.id);
      return {
        ok: true,
        json: async () => ({
          suggestions: ids.map((id) => ({ transaction_id: id, category: "shopping", confidence: 0.9, reason: "shop" })),
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await autoClassifyUnconfirmed(store)();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const sizes = fetchMock.mock.calls.map((args) => (JSON.parse(String(args[1].body)) as { transactions: unknown[] }).transactions.length);
    expect(sizes).toEqual([5, 2]);
    expect(result).toMatchObject({ checked: 7, applied: 5, no_model_answer: 2 });
  });

  it("moves old unmatched other rows to unconfirmed once, with an audit row", async () => {
    const store = createMemoryStore();
    const account = await checking(store);
    await store.upsertTransaction({ ...incoming(account.id, "old", "MYSTERY 4411"), category: "other" });
    await store.upsertTransaction({
      ...incoming(account.id, "mine", "MYSTERY 9"),
      category: "other",
      categorySource: "human",
      categoryConfirmed: true,
    });

    await reclassifyStoredTransactions(store);
    await reclassifyStoredTransactions(store);

    const old = await store.getTransactionByExternalId("old");
    expect(old).toMatchObject({ category: "unconfirmed", categorySource: "undetermined" });
    expect((await store.getTransactionByExternalId("mine"))?.category).toBe("other");
    const audits = await store.listClassificationAudits(old?.id);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ action: "unknown_backfill", previousCategory: "other" });
  });

  it("a merchant rule overrides earlier model results for that merchant", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          suggestions: [
            { transaction_id: "a", category: "shopping", confidence: 0.9, reason: "store" },
            { transaction_id: "b", category: "shopping", confidence: 0.9, reason: "store" },
          ],
        }),
      }),
    );
    process.env.LIFEOS_CORE_URL = "http://core.test";
    const store = createMemoryStore();
    const app = createApp({ store, plaid: createFakePlaid(), encrypt: (v) => v, decrypt: (v) => v });
    const account = await checking(store);
    await ingestTransactions(store)(
      [incoming(account.id, "a", "ACME WIDGET"), { ...incoming(account.id, "b", "ACME WIDGET"), date: "2026-08-13" }],
      [],
    );
    const a = await store.getTransactionByExternalId("a");

    await app.setTransactionCategory(a!.id, "dining");

    const b = await store.getTransactionByExternalId("b");
    expect(b).toMatchObject({ category: "dining", categorySource: "rule" });
    const audits = await store.listClassificationAudits(b?.id);
    expect(audits.at(-1)).toMatchObject({ action: "rule_reclassify", previousCategory: "shopping" });
  });

  it("a human change or a rule override leaves no stale AI proposal on the row", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          suggestions: [
            { transaction_id: "a", category: "shopping", confidence: 0.9, reason: "store", evidence: ["web: store"] },
            { transaction_id: "b", category: "medical", confidence: 0.5, reason: "maybe", evidence: ["web: clinic?"] },
          ],
        }),
      }),
    );
    process.env.LIFEOS_CORE_URL = "http://core.test";
    const store = createMemoryStore();
    const app = createApp({ store, plaid: createFakePlaid(), encrypt: (v) => v, decrypt: (v) => v });
    const account = await checking(store);
    await ingestTransactions(store)(
      [incoming(account.id, "a", "ACME WIDGET"), incoming(account.id, "b", "ACME ZORP")],
      [],
    );
    const a = await store.getTransactionByExternalId("a");
    const b = await store.getTransactionByExternalId("b");
    expect(b).toMatchObject({ suggestedCategory: "medical", categoryEvidence: ["web: clinic?"] });

    // Human picks a category for b only.
    await app.setTransactionCategory(b!.id, "dining", "single");
    expect(await store.getTransactionByExternalId("b")).toMatchObject({
      category: "dining",
      categorySource: "human",
      categoryConfidenceMilli: null,
      categoryReason: null,
      suggestedCategory: null,
      categoryEvidence: [],
      reviewFlag: null,
    });

    // A merchant rule for ACME WIDGET overrides the AI result on a.
    await store.upsertMerchantTag({ needle: "ACME WIDGET", category: "home", source: "user", label: "Acme" });
    await reclassifyStoredTransactions(store);
    expect(await store.getTransactionByExternalId("a")).toMatchObject({
      category: "home",
      categorySource: "rule",
      categoryConfidenceMilli: null,
      categoryReason: null,
      suggestedCategory: null,
      categoryEvidence: [],
    });
    // Rows the rule already owned are tidied too.
    await store.upsertTransaction({
      ...incoming(account.id, "c", "ACME WIDGET"),
      category: "home",
      categorySource: "rule",
      suggestedCategory: "income",
      categoryEvidence: ["old"],
    });
    await reclassifyStoredTransactions(store);
    expect(await store.getTransactionByExternalId("c")).toMatchObject({ suggestedCategory: null, categoryEvidence: [] });

    // The AI's original proposal is still in the history.
    expect((await store.listClassificationAudits(a?.id))[0]).toMatchObject({ action: "model_applied", category: "shopping" });
  });

  it("single scope changes only that row and creates no merchant rule", async () => {
    const store = createMemoryStore();
    const app = createApp({ store, plaid: createFakePlaid(), encrypt: (v) => v, decrypt: (v) => v });
    const account = await checking(store);
    await store.upsertTransaction({ ...incoming(account.id, "a", "ACME WIDGET"), category: "unconfirmed" });
    await store.upsertTransaction({ ...incoming(account.id, "b", "ACME WIDGET"), category: "unconfirmed" });
    const a = await store.getTransactionByExternalId("a");

    await expect(app.setTransactionCategory(a!.id, "gift" as string, "single")).rejects.toThrow();
    await expect(app.setTransactionCategory(a!.id, "unconfirmed", "single")).rejects.toThrow();
    await app.setTransactionCategory(a!.id, "travel", "single");

    expect(await store.getTransactionByExternalId("a")).toMatchObject({ category: "travel", categoryConfirmed: true });
    expect((await store.getTransactionByExternalId("b"))?.category).toBe("unconfirmed");
    expect(await store.listMerchantTags()).toEqual(expect.not.arrayContaining([expect.objectContaining({ source: "user" })]));
    expect((await store.listClassificationAudits(a?.id)).at(-1)).toMatchObject({
      action: "human_single",
      previousCategory: "unconfirmed",
    });
  });
});

describe("auto-apply threshold", () => {
  it("applies at 0.7 and keeps 0.69 unconfirmed with the suggestion", async () => {
    const { decideIncomingClassification } = await import("@/application/classify-incoming");
    const at = decideIncomingClassification({
      ruleCategory: "other",
      suggestion: { category: "dining", confidence: 0.7, reason: "food truck", evidence: [] },
      invalid: false,
    });
    expect(at).toMatchObject({ category: "dining", source: "model" });
    const below = decideIncomingClassification({
      ruleCategory: "other",
      suggestion: { category: "dining", confidence: 0.69, reason: "maybe", evidence: [] },
      invalid: false,
    });
    expect(below).toMatchObject({ category: "unconfirmed", suggestedCategory: "dining" });
  });
});
