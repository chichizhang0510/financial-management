import { describe, expect, it } from "vitest";
import {
  cashRunway,
  categorySpendRows,
  detectAnomalies,
  isFeeOrInterest,
  lastSnapshotPerDay,
  netWorthDelta,
  periodDelta,
  topMerchants,
} from "@/domain/analysis";

const tx = (
  overrides: Partial<{
    id: string;
    posted: boolean;
    excluded: boolean;
    date: string;
    category: string;
    amountCents: number;
    name: string;
    merchantName: string | null;
    obligationId: string | null;
  }>,
) => ({
  id: "tx",
  posted: true,
  excluded: false,
  date: "2026-08-12",
  category: "groceries",
  amountCents: 5000,
  name: "SAFEWAY",
  merchantName: "Safeway",
  obligationId: null,
  ...overrides,
});

describe("periodDelta", () => {
  it("computes percent against the prior period", () => {
    expect(periodDelta(12000, 10000)).toEqual({
      current_cents: 12000,
      prior_cents: 10000,
      delta_cents: 2000,
      delta_pct: 20,
    });
  });

  it("leaves percent empty when prior is zero and current is not", () => {
    expect(periodDelta(5000, 0).delta_pct).toBeNull();
  });
});

describe("categorySpendRows", () => {
  it("orders categories by current-period spend", () => {
    const rows = categorySpendRows(
      [tx({ category: "groceries", amountCents: 1200 }), tx({ category: "dining", amountCents: 3500 })],
      [],
      "2026-08-01",
      "2026-08-31",
      "2026-07-01",
      "2026-07-31",
    );
    expect(rows.map((row) => row.category)).toEqual(["dining", "groceries"]);
  });
});

describe("cashRunway", () => {
  const now = new Date("2026-08-17T20:00:00Z");

  it("waits for three closed months of history", () => {
    expect(
      cashRunway({
        cashCents: 300000,
        firstTxDate: "2026-07-01",
        livingByClosedMonth: [{ month: "2026-07", spent_cents: 100000 }],
        now,
      }).status,
    ).toBe("accumulating");
  });

  it("divides cash by the average living spend of the last three closed months", () => {
    const result = cashRunway({
      cashCents: 300000,
      firstTxDate: "2026-04-01",
      livingByClosedMonth: [
        { month: "2026-05", spent_cents: 100000 },
        { month: "2026-06", spent_cents: 100000 },
        { month: "2026-07", spent_cents: 100000 },
      ],
      now,
    });
    expect(result.status).toBe("ready");
    expect(result.months).toBe(3);
    expect(result.avg_living_spend_cents).toBe(100000);
  });
});

describe("net worth snapshots", () => {
  it("keeps the last snapshot of each day and does not invent gaps", () => {
    expect(
      lastSnapshotPerDay([
        { asOfDate: "2026-08-10", liquidNetWorthCents: 100, capturedAt: new Date("2026-08-10T10:00:00Z") },
        { asOfDate: "2026-08-10", liquidNetWorthCents: 120, capturedAt: new Date("2026-08-10T18:00:00Z") },
        { asOfDate: "2026-08-17", liquidNetWorthCents: 140, capturedAt: new Date("2026-08-17T18:00:00Z") },
      ]),
    ).toEqual([
      { date: "2026-08-10", liquid_net_worth_cents: 120 },
      { date: "2026-08-17", liquid_net_worth_cents: 140 },
    ]);
  });

  it("uses a 7-day baseline when one exists", () => {
    const delta = netWorthDelta(
      [
        { date: "2026-08-10", liquid_net_worth_cents: 100000 },
        { date: "2026-08-17", liquid_net_worth_cents: 110000 },
      ],
      "2026-08-17",
    );
    expect(delta.window).toBe("7d");
    expect(delta.delta_cents).toBe(10000);
    expect(delta.delta_pct).toBe(10);
  });
});

describe("merchants and fees", () => {
  it("ranks living-spend merchants and skips Zelle", () => {
    expect(
      topMerchants(
        [
          tx({ id: "1", merchantName: "H Mart", amountCents: 8000 }),
          tx({ id: "2", merchantName: "H Mart", amountCents: 2000 }),
          tx({ id: "3", category: "transfer", name: "ZELLE TO SAM", merchantName: null, amountCents: 20000 }),
        ],
        "2026-08-01",
        "2026-08-17",
      ),
    ).toEqual([{ name: "H Mart", spent_cents: 10000 }]);
  });

  it("detects bank fees without matching coffee", () => {
    expect(isFeeOrInterest("ANNUAL FEE")).toBe(true);
    expect(isFeeOrInterest("INTEREST CHARGE")).toBe(true);
    expect(isFeeOrInterest("STARBUCKS COFFEE")).toBe(false);
  });
});

describe("detectAnomalies", () => {
  it("flags a 3x category spike, a new merchant, and a same-amount duplicate", () => {
    const txs = [
      tx({ id: "g1", date: "2026-06-01", amountCents: 4000 }),
      tx({ id: "g2", date: "2026-06-15", amountCents: 4000 }),
      tx({ id: "g3", date: "2026-07-01", amountCents: 4000 }),
      tx({ id: "spike", date: "2026-08-12", amountCents: 15000, merchantName: "Costco" }),
      tx({ id: "dup-a", date: "2026-08-10", amountCents: 2200, merchantName: "Uber", category: "transport", name: "UBER" }),
      tx({ id: "dup-b", date: "2026-08-11", amountCents: 2200, merchantName: "Uber", category: "transport", name: "UBER" }),
    ];
    const anomalies = detectAnomalies(txs, "2026-08-01", "2026-08-17");
    expect(anomalies.some((row) => row.kind === "spike" && row.transaction_id === "spike")).toBe(true);
    expect(anomalies.some((row) => row.kind === "new_merchant" && row.transaction_id === "spike")).toBe(true);
    expect(anomalies.some((row) => row.kind === "duplicate")).toBe(true);
    expect(anomalies.length).toBeLessThanOrEqual(5);
  });

  it("skips the spike rule without enough history", () => {
    const anomalies = detectAnomalies(
      [tx({ id: "only", date: "2026-08-12", amountCents: 20000, merchantName: "New Shop" })],
      "2026-08-01",
      "2026-08-17",
    );
    expect(anomalies.every((row) => row.kind !== "spike")).toBe(true);
    expect(anomalies.some((row) => row.kind === "new_merchant")).toBe(true);
  });
});
