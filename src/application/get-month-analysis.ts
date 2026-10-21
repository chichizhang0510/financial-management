import {
  categorySpendRows,
  dailyCumulative,
  dailyPendingCumulative,
  detectAnomalies,
  isBillTxn,
  isFeeOrInterest,
  isSubscriptionTxn,
  isTransferTxn,
  merchantLabel,
  periodDelta,
  topMerchants,
} from "@/domain/analysis";
import {
  addCalendarDays,
  daysInMonth,
  elapsedDays,
  parseAnalysisRange,
  parseYearMonth,
  resolveAnalysisWindow,
} from "@/domain/month";
import { dateInInclusiveRange, isLivingSpendTxn, spendAmount, sumLivingSpendInRange } from "@/domain/spend";
import { ValidationError } from "./errors";
import {
  STALE_MS,
  freshnessPayload,
  latestSync,
  phase1Alerts,
  reclassifyStoredTransactions,
  toNamedTxn,
  toSpendTxn,
  toTxDto,
} from "./panel";
import type { FinanceStore } from "./ports";

export function getMonthAnalysis(store: FinanceStore) {
  return async function run(input: { range?: string; month?: string } = {}) {
    const range = parseAnalysisRange(input.range);
    if (input.month) {
      try {
        parseYearMonth(input.month);
      } catch {
        throw new ValidationError("invalid_month", "month must be YYYY-MM.");
      }
    }

    const window = resolveAnalysisWindow(range, new Date(), input.month);
    const historyFrom = addCalendarDays(window.start, -180);
    await reclassifyStoredTransactions(store);
    const [items, accounts, txs] = await Promise.all([
      store.listItems(),
      store.listAccounts(),
      store.listTransactions({ from: historyFrom, to: window.end }),
    ]);

    const visibleAccounts = accounts.filter((account) => !account.excluded);
    const lastSyncedAt = latestSync(items, accounts);
    const connected = items.length > 0 || visibleAccounts.length > 0;
    const named = txs.map(toNamedTxn);
    const spendTxs = txs.map(toSpendTxn);
    const inWindow = named.filter((tx) => dateInInclusiveRange(tx.date, window.start, window.end));

    const spentCents = sumLivingSpendInRange(spendTxs, window.start, window.end);
    const priorSpentCents = sumLivingSpendInRange(spendTxs, window.priorStart, window.priorEnd);
    const compare = periodDelta(spentCents, priorSpentCents);
    const pendingCents = inWindow
      .filter((tx) => !tx.posted && isLivingSpendTxn(tx))
      .reduce((sum, tx) => sum + tx.amountCents, 0);

    const bills = inWindow.filter(isBillTxn);
    const subscriptions = inWindow.filter(isSubscriptionTxn);
    const billsCents = bills.reduce((sum, tx) => sum + spendAmount(tx), 0);
    const subscriptionsCents = subscriptions.reduce((sum, tx) => sum + spendAmount(tx), 0);
    const floorCents = billsCents + subscriptionsCents;
    const discretionaryCents = spentCents - floorCents;

    const fees = inWindow.filter((tx) => !tx.excluded && isFeeOrInterest(tx.name) && tx.amountCents > 0);
    const transfers = inWindow.filter((tx) => isTransferTxn(tx) && tx.amountCents !== 0);
    const series = dailyCumulative(window.start, window.end, spendTxs);
    const { year, month: monthNum } = parseYearMonth(window.yearMonth);

    return {
      schema_version: 1,
      range,
      month: window.yearMonth,
      start_date: window.start,
      end_date: window.end,
      prior: { start_date: window.priorStart, end_date: window.priorEnd },
      connected,
      freshness: freshnessPayload(lastSyncedAt),
      alerts: phase1Alerts({
        connected,
        lastSyncedAt,
        stale: lastSyncedAt ? Date.now() - lastSyncedAt.getTime() > STALE_MS : false,
      }),
      stats: {
        spent_cents: spentCents,
        prior_spent_cents: compare.prior_cents,
        delta_cents: compare.delta_cents,
        delta_pct: compare.delta_pct,
        pending_cents: pendingCents,
        floor_cents: floorCents,
        discretionary_cents: discretionaryCents,
        bills_cents: billsCents,
        subscriptions_cents: subscriptionsCents,
        fees_cents: fees.reduce((sum, tx) => sum + tx.amountCents, 0),
        elapsed_days: elapsedDays(window.yearMonth),
        days_in_month: daysInMonth(year, monthNum),
      },
      spend_series: {
        dates: series.dates,
        cumulative_spent_cents: series.cumulative_cents,
        pending_cumulative_cents: dailyPendingCumulative(window.start, window.end, spendTxs),
        prior_cumulative_spent_cents: dailyCumulative(window.priorStart, window.priorEnd, spendTxs).cumulative_cents,
      },
      spend_by_category: categorySpendRows(
        spendTxs,
        spendTxs,
        window.start,
        window.end,
        window.priorStart,
        window.priorEnd,
      ),
      bills: bills.map(toLine),
      subscriptions: subscriptions.map(toLine),
      merchants: topMerchants(named, window.start, window.end, 5),
      transfers: transfers.map(toLine),
      fees: fees.map(toLine),
      anomalies: detectAnomalies(named, window.start, window.end),
      pending_transactions: inWindow
        .filter((tx) => !tx.posted && !tx.excluded && tx.amountCents > 0)
        .slice(0, 12)
        .map(toLine),
      recent_transactions: txs
        .filter((tx) => dateInInclusiveRange(tx.date, window.start, window.end))
        .slice(0, 12)
        .map(toTxDto),
    };
  };
}

function toLine(tx: ReturnType<typeof toNamedTxn>) {
  return {
    id: tx.id,
    date: tx.date,
    name: merchantLabel(tx),
    category: tx.category,
    amount_cents: tx.amountCents,
    posted: tx.posted,
  };
}
