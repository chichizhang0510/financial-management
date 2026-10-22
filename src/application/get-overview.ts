import { cashRunway, lastSnapshotPerDay, netWorthDelta } from "@/domain/analysis";
import { addCalendarDays, currentYearMonth, lastClosedYearMonths, monthDateRange, todayIsoDate } from "@/domain/month";
import { cashTotals, sumLivingSpend } from "@/domain/spend";
import {
  STALE_MS,
  freshnessPayload,
  latestSync,
  phase1Alerts,
  recordBalanceSnapshot,
  toAccountDto,
  toSpendTxn,
} from "./panel";
import type { FinanceStore } from "./ports";

export type OverviewSeriesRange = "this_month" | "last_3_days" | "last_90_days" | "last_6_months" | "last_year" | "custom";

function overviewWindow(input: { range?: string; from?: string; to?: string }, now: Date) {
  const end = todayIsoDate(now);
  const range: OverviewSeriesRange =
    input.range === "last_3_days" ||
    input.range === "last_90_days" ||
    input.range === "last_6_months" ||
    input.range === "last_year" ||
    input.range === "custom"
      ? input.range
      : "this_month";

  if (range === "custom") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.from ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(input.to ?? "")) {
      throw new Error("Custom overview range needs a valid start and end date.");
    }
    if ((input.from ?? "") > (input.to ?? "")) throw new Error("Custom overview range starts after it ends.");
    return { range, start: input.from as string, end: input.to as string };
  }

  if (range === "this_month") {
    const { start } = monthDateRange(currentYearMonth(now), Number(end.slice(-2)));
    return { range, start, end };
  }
  const days = range === "last_3_days" ? 3 : range === "last_90_days" ? 90 : range === "last_6_months" ? 183 : 365;
  return { range, start: addCalendarDays(end, -(days - 1)), end };
}

export function getOverview(store: FinanceStore) {
  return async function run(input: { range?: string; from?: string; to?: string } = {}) {
    const now = new Date();
    const asOf = todayIsoDate(now);
    const window = overviewWindow(input, now);
    const [items, accounts, snapshots, txs] = await Promise.all([
      store.listItems(),
      store.listAccounts(),
      store.listBalanceSnapshots(),
      store.listTransactions(),
    ]);

    const visibleAccounts = accounts.filter((account) => !account.excluded);
    const totals = cashTotals(visibleAccounts);
    const lastSyncedAt = latestSync(items, accounts);
    const connected = items.length > 0 || visibleAccounts.length > 0;

    if (connected && visibleAccounts.length > 0 && !snapshots.some((row) => row.asOfDate === asOf)) {
      const written = await recordBalanceSnapshot(store, now);
      if (written) snapshots.push(written);
    }

    const allSeries = lastSnapshotPerDay(snapshots);
    const series = allSeries.filter((point) => point.date >= window.start && point.date <= window.end);
    const change = netWorthDelta(series, window.end);
    const spendTxs = txs.map(toSpendTxn);
    const firstTxDate = txs.map((tx) => tx.date).sort()[0] ?? null;
    const closedMonths = lastClosedYearMonths(now, 3);
    const runway = cashRunway({
      cashCents: totals.cashTotalCents,
      firstTxDate,
      livingByClosedMonth: closedMonths.map((month) => ({
        month,
        spent_cents: sumLivingSpend(spendTxs, month),
      })),
      now,
    });

    const cashAccounts = visibleAccounts.filter((account) => account.includeInCash);
    const creditAccounts = visibleAccounts.filter((account) => account.type === "credit");
    const otherAccounts = visibleAccounts.filter(
      (account) => !account.includeInCash && account.type !== "credit",
    );

    return {
      schema_version: 1,
      chart_window: window,
      connected,
      freshness: freshnessPayload(lastSyncedAt),
      alerts: phase1Alerts({
        connected,
        lastSyncedAt,
        stale: lastSyncedAt ? Date.now() - lastSyncedAt.getTime() > STALE_MS : false,
      }),
      stats: {
        cash_total_cents: totals.cashTotalCents,
        liquid_net_worth_cents: totals.liquidNetWorthCents,
        credit_debt_cents: creditAccounts.reduce((sum, account) => sum + account.balanceCents, 0),
        net_worth_delta_cents: change.delta_cents,
        net_worth_delta_pct: change.delta_pct,
        delta_window: change.window,
      },
      runway: {
        status: runway.status,
        months: runway.months,
        avg_living_spend_cents: runway.avg_living_spend_cents,
        closed_months_used: runway.closed_months_used,
      },
      net_worth_series: series,
      accounts: {
        cash: cashAccounts.map(toAccountDto),
        credit: creditAccounts.map(toAccountDto),
        other: otherAccounts.map(toAccountDto),
      },
    };
  };
}
