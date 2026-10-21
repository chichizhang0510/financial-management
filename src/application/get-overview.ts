import { cashRunway, lastSnapshotPerDay, netWorthDelta } from "@/domain/analysis";
import { lastClosedYearMonths, todayIsoDate } from "@/domain/month";
import { cashTotals, sumLivingSpend } from "@/domain/spend";
import {
  STALE_MS,
  freshnessPayload,
  latestSync,
  phase1Alerts,
  reclassifyStoredTransactions,
  recordBalanceSnapshot,
  toAccountDto,
  toSpendTxn,
} from "./panel";
import type { FinanceStore } from "./ports";

export function getOverview(store: FinanceStore) {
  return async function run() {
    const now = new Date();
    const asOf = todayIsoDate(now);
    await reclassifyStoredTransactions(store);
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

    const series = lastSnapshotPerDay(snapshots);
    const change = netWorthDelta(series, asOf);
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
