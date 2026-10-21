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
    expect(countsAsSpend({ ...base, amountCents: -100 }, "2026-08")).toBe(false);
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
