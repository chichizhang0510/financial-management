import { SPEND_CATEGORIES } from "@/domain/category";
import { currentYearMonth, daysInMonth, elapsedDays, parseYearMonth, todayInLosAngeles } from "@/domain/month";
import { cashTotals, countsAsLivingSpend, spendAmount } from "@/domain/spend";
import { ValidationError } from "./errors";
import {
  STALE_MS,
  freshnessPayload,
  latestSync,
  phase1Alerts,
  reclassifyStoredTransactions,
  toAccountDto,
  toSpendTxn,
  toTxDto,
} from "./panel";
import type { FinanceStore } from "./ports";

export function getDashboard(store: FinanceStore) {
  return async function run(monthInput?: string) {
    const month = resolveMonth(monthInput);
    const { year, month: monthNum } = parseYearMonth(month);
    const today = todayInLosAngeles();
    const asOf =
      today.year === year && today.month === monthNum
        ? `${month}-${String(today.day).padStart(2, "0")}`
        : `${month}-${String(daysInMonth(year, monthNum)).padStart(2, "0")}`;

    await reclassifyStoredTransactions(store);
    const [items, accounts, monthTxs, recent] = await Promise.all([
      store.listItems(),
      store.listAccounts(),
      store.listTransactions({ month }),
      store.listTransactions(),
    ]);

    const visibleAccounts = accounts.filter((a) => !a.excluded);
    const totals = cashTotals(visibleAccounts);
    const spendTxs = monthTxs.map(toSpendTxn);
    const spentCents = spendTxs
      .filter((tx) => countsAsLivingSpend(tx, month))
      .reduce((sum, tx) => sum + spendAmount(tx), 0);
    const pendingCents = monthTxs
      .filter((tx) => !tx.posted && !tx.excluded && !tx.removed && tx.amountCents > 0)
      .reduce((sum, tx) => sum + tx.amountCents, 0);

    const spendByCategory = SPEND_CATEGORIES.map((category) => ({
      category,
      spent_cents: spendTxs
        .filter((tx) => countsAsLivingSpend(tx, month) && tx.category === category)
        .reduce((sum, tx) => sum + spendAmount(tx), 0),
    })).filter((row) => row.spent_cents !== 0);

    const lastSyncedAt = latestSync(items, accounts);
    const connected = items.length > 0 || visibleAccounts.length > 0;

    return {
      schema_version: 1,
      month,
      as_of: asOf,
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
        budget_surplus_cents: null,
        spent_cents: spentCents,
        total_cap_cents: null,
        committed_this_month_cents: 0,
        committed_paid_cents: 0,
        suggested_living_cap_cents: null,
        pace_allowed_cents: null,
        pace_surplus_cents: null,
        elapsed_days: elapsedDays(month),
        days_in_month: daysInMonth(year, monthNum),
        goals_on_track: 0,
        goals_total: 0,
        pending_cents: pendingCents,
      },
      assignments: [],
      assignment_drift_cents: 0,
      accounts: visibleAccounts.map(toAccountDto),
      spend_series: buildSpendSeries(spendTxs, month, asOf),
      spend_by_category: spendByCategory,
      envelopes: [],
      goals: [],
      gate: null,
      captures_inbox: { needs_review: 0, unmatched: 0, failed: 0 },
      waterfall: null,
      obligations: [],
      upcoming: [],
      anomalies: [],
      recent_transactions: recent.filter((tx) => !tx.removed).slice(0, 12).map(toTxDto),
    };
  };
}

function resolveMonth(monthInput?: string): string {
  if (!monthInput) return currentYearMonth();
  try {
    parseYearMonth(monthInput);
    return monthInput;
  } catch {
    throw new ValidationError("invalid_month", "month must be YYYY-MM.");
  }
}

function buildSpendSeries(txs: ReturnType<typeof toSpendTxn>[], month: string, asOf: string) {
  const endDay = Number(asOf.slice(-2));
  const dates: string[] = [];
  const cumulative: number[] = [];
  let running = 0;
  for (let day = 1; day <= endDay; day += 1) {
    const date = `${month}-${String(day).padStart(2, "0")}`;
    running += txs
      .filter((tx) => countsAsLivingSpend(tx, month) && tx.date === date)
      .reduce((sum, tx) => sum + spendAmount(tx), 0);
    dates.push(date);
    cumulative.push(running);
  }
  return {
    dates,
    cumulative_spent_cents: cumulative,
    pace_cents: [] as number[],
  };
}
