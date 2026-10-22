import { describe, expect, it } from "vitest";
import { mapPlaidPfc } from "@/domain/category";
import { cashTotals, countsAsLivingSpend, countsAsSpend, isLivingSpendTxn, sumLivingSpend } from "@/domain/spend";

const base = {
  posted: true,
  excluded: false,
  date: "2026-08-12",
  category: "groceries",
  amountCents: 4782,
};

describe("spend classification", () => {
  it("counts posted grocery spend in month", () => {
    expect(isLivingSpendTxn(base)).toBe(true);
    expect(countsAsSpend(base, "2026-08")).toBe(true);
    expect(countsAsLivingSpend(base, "2026-08")).toBe(true);
  });

  it("counts pending card spend in the month, because the money already left", () => {
    expect(isLivingSpendTxn({ ...base, posted: false })).toBe(true);
    expect(countsAsSpend({ ...base, posted: false }, "2026-08")).toBe(true);
    expect(countsAsLivingSpend({ ...base, posted: false }, "2026-08")).toBe(true);
  });

  it("skips excluded, transfers, income, and other months", () => {
    expect(countsAsSpend({ ...base, excluded: true }, "2026-08")).toBe(false);
    expect(countsAsSpend({ ...base, category: "transfer" }, "2026-08")).toBe(false);
    // A refund in a spend category counts (it offsets charges); see "refunds" below.
    expect(countsAsSpend({ ...base, amountCents: -100 }, "2026-08")).toBe(true);
    expect(countsAsSpend({ ...base, category: "unconfirmed", amountCents: -100 }, "2026-08")).toBe(false);
    expect(countsAsSpend(base, "2026-07")).toBe(false);
  });

  it("drops obligation-linked spend from living total", () => {
    const rent = { ...base, category: "housing", obligationId: "ob-1", amountCents: 200000 };
    expect(countsAsSpend(rent, "2026-08")).toBe(true);
    expect(countsAsLivingSpend(rent, "2026-08")).toBe(false);
    expect(sumLivingSpend([base, rent], "2026-08")).toBe(4782);
  });
});

describe("mapPlaidPfc", () => {
  it("maps grocery and restaurant details", () => {
    expect(mapPlaidPfc("FOOD_AND_DRINK", "FOOD_AND_DRINK_GROCERIES")).toBe("groceries");
    expect(mapPlaidPfc("FOOD_AND_DRINK", "FOOD_AND_DRINK_RESTAURANT")).toBe("dining");
    expect(mapPlaidPfc("INCOME")).toBe("income");
    expect(mapPlaidPfc("TRANSFER_OUT")).toBe("transfer");
  });
});

describe("cashTotals", () => {
  it("subtracts credit balances from cash", () => {
    const totals = cashTotals([
      { type: "depository", includeInCash: true, excluded: false, balanceCents: 1428000 },
      { type: "depository", includeInCash: true, excluded: false, balanceCents: 5012000 },
      { type: "credit", includeInCash: false, excluded: false, balanceCents: 284000 },
    ]);
    expect(totals.cashTotalCents).toBe(6440000);
    expect(totals.liquidNetWorthCents).toBe(6156000);
  });
});

describe("refunds", () => {
  const base = { posted: true, excluded: false, date: "2026-10-01", obligationId: null };
  it("a refund offsets the charge in the same category", () => {
    const txs = [
      { ...base, category: "transport", amountCents: 60970 },
      { ...base, category: "transport", amountCents: 36550 },
      { ...base, date: "2026-10-14", category: "transport", amountCents: -60970 },
    ];
    expect(sumLivingSpend(txs, "2026-10", "transport")).toBe(36550);
  });

  it("money in under unconfirmed or non-spend categories never offsets spend", () => {
    const txs = [
      { ...base, category: "dining", amountCents: 2000 },
      { ...base, category: "unconfirmed", amountCents: -200000 },
      { ...base, category: "income", amountCents: -500000 },
      { ...base, category: "unconfirmed", amountCents: 1500 },
    ];
    expect(sumLivingSpend(txs, "2026-10")).toBe(3500);
  });
});

describe("Zelle", () => {
  const base = { posted: true, excluded: false, date: "2026-10-01", obligationId: null };
  it("money sent by Zelle is spend; money received back offsets it", () => {
    const txs = [
      { ...base, category: "people", amountCents: 120000 },
      { ...base, category: "people", amountCents: 4400 },
      { ...base, category: "people", amountCents: -2000 },
      { ...base, category: "transfer", amountCents: 600000 },
    ];
    expect(sumLivingSpend(txs, "2026-10")).toBe(122400);
  });
});
