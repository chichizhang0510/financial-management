import { SPEND_CATEGORIES, isSpendCategory } from "./category";
import { addCalendarDays, lastClosedYearMonths, type YearMonth } from "./month";
import {
  dateInInclusiveRange,
  isLivingSpendTxn,
  isSpendCharge,
  spendAmount,
  type SpendTxn,
} from "./spend";

export type NamedTxn = SpendTxn & {
  id: string;
  name: string;
  merchantName: string | null;
};

export type PeriodDelta = {
  current_cents: number;
  prior_cents: number;
  delta_cents: number;
  delta_pct: number | null;
};

export type AnomalyKind = "spike" | "new_merchant" | "duplicate";

export type Anomaly = {
  id: string;
  kind: AnomalyKind;
  message: string;
  transaction_id: string;
  date: string;
  amount_cents: number;
};

export function periodDelta(currentCents: number, priorCents: number): PeriodDelta {
  const deltaCents = currentCents - priorCents;
  const deltaPct = priorCents === 0 ? (currentCents === 0 ? 0 : null) : (deltaCents / priorCents) * 100;
  return {
    current_cents: currentCents,
    prior_cents: priorCents,
    delta_cents: deltaCents,
    delta_pct: deltaPct,
  };
}

export function dailyCumulative(start: string, end: string, txs: SpendTxn[]): {
  dates: string[];
  cumulative_cents: number[];
} {
  const dates: string[] = [];
  const cumulative: number[] = [];
  let running = 0;
  for (let date = start; date <= end; date = addCalendarDays(date, 1)) {
    running += txs
      .filter((tx) => isLivingSpendTxn(tx) && tx.date === date)
      .reduce((sum, tx) => sum + spendAmount(tx), 0);
    dates.push(date);
    cumulative.push(running);
  }
  return { dates, cumulative_cents: cumulative };
}

export function dailyPendingCumulative(
  start: string,
  end: string,
  txs: Array<SpendTxn & { posted: boolean }>,
): number[] {
  const values: number[] = [];
  let running = 0;
  for (let date = start; date <= end; date = addCalendarDays(date, 1)) {
    running += txs
      .filter(
        (tx) =>
          !tx.posted &&
          !tx.excluded &&
          tx.date === date &&
          tx.amountCents > 0 &&
          isSpendCategory(tx.category),
      )
      .reduce((sum, tx) => sum + tx.amountCents, 0);
    values.push(running);
  }
  return values;
}

export function isBillTxn(tx: SpendTxn): boolean {
  return isLivingSpendTxn(tx) && tx.category === "housing";
}

export function isSubscriptionTxn(tx: SpendTxn): boolean {
  return isLivingSpendTxn(tx) && tx.category === "subscriptions";
}

export function isTransferTxn(tx: NamedTxn): boolean {
  if (tx.excluded) return false;
  // Only moves between the operator's own accounts. Zelle to people is spend ("people").
  return tx.category === "transfer";
}

export function isFeeOrInterest(name: string): boolean {
  const hay = name.toUpperCase();
  if (hay.includes("COFFEE")) return false;
  return (
    hay.includes("ANNUAL FEE") ||
    hay.includes("FINANCE CHARGE") ||
    hay.includes("LATE FEE") ||
    hay.includes("OVERDRAFT") ||
    hay.includes("ATM FEE") ||
    hay.includes("INTEREST CHARGE") ||
    /(^|[^A-Z])INTEREST([^A-Z]|$)/.test(hay) ||
    /(^|[^A-Z])FEE([^A-Z]|$)/.test(hay)
  );
}

export function merchantKey(tx: Pick<NamedTxn, "name" | "merchantName">): string {
  return (tx.merchantName ?? tx.name).trim().toUpperCase();
}

export function merchantLabel(tx: Pick<NamedTxn, "name" | "merchantName">): string {
  return (tx.merchantName ?? tx.name).trim();
}

export function topMerchants(txs: NamedTxn[], start: string, end: string, limit = 5): Array<{
  name: string;
  spent_cents: number;
}> {
  const totals = new Map<string, { name: string; spent_cents: number }>();
  for (const tx of txs) {
    if (!isLivingSpendTxn(tx) || !dateInInclusiveRange(tx.date, start, end)) continue;
    if (isTransferTxn(tx) || isFeeOrInterest(tx.name)) continue;
    const key = merchantKey(tx);
    const row = totals.get(key) ?? { name: merchantLabel(tx), spent_cents: 0 };
    row.spent_cents += spendAmount(tx);
    totals.set(key, row);
  }
  return [...totals.values()]
    .filter((row) => row.spent_cents > 0)
    .sort((a, b) => b.spent_cents - a.spent_cents)
    .slice(0, limit);
}

export function categorySpendRows(
  current: SpendTxn[],
  prior: SpendTxn[],
  currentStart: string,
  currentEnd: string,
  priorStart: string,
  priorEnd: string,
): Array<{ category: string; spent_cents: number; prior_cents: number; delta_cents: number }> {
  return SPEND_CATEGORIES.map((category) => {
    const spent = current
      .filter((tx) => isLivingSpendTxn(tx) && tx.category === category && dateInInclusiveRange(tx.date, currentStart, currentEnd))
      .reduce((sum, tx) => sum + spendAmount(tx), 0);
    const priorCents = prior
      .filter((tx) => isLivingSpendTxn(tx) && tx.category === category && dateInInclusiveRange(tx.date, priorStart, priorEnd))
      .reduce((sum, tx) => sum + spendAmount(tx), 0);
    return { category, spent_cents: spent, prior_cents: priorCents, delta_cents: spent - priorCents };
  })
    .filter((row) => row.spent_cents !== 0 || row.prior_cents !== 0)
    .sort((left, right) => right.spent_cents - left.spent_cents || left.category.localeCompare(right.category));
}

export function cashRunway(input: {
  cashCents: number;
  firstTxDate: string | null;
  livingByClosedMonth: Array<{ month: YearMonth; spent_cents: number }>;
  now?: Date;
}): { status: "ready" | "accumulating" | "no_spend"; months: number | null; avg_living_spend_cents: number | null; closed_months_used: number } {
  const needed = lastClosedYearMonths(input.now, 3);
  const byMonth = new Map(input.livingByClosedMonth.map((row) => [row.month, row.spent_cents]));
  const historyReady = Boolean(input.firstTxDate && input.firstTxDate <= `${needed[0]}-01`);
  if (!historyReady) {
    return { status: "accumulating", months: null, avg_living_spend_cents: null, closed_months_used: 0 };
  }
  const spends = needed.map((month) => byMonth.get(month) ?? 0);
  const avg = Math.round(spends.reduce((sum, value) => sum + value, 0) / needed.length);
  if (avg <= 0) {
    return { status: "no_spend", months: null, avg_living_spend_cents: 0, closed_months_used: needed.length };
  }
  return {
    status: "ready",
    months: input.cashCents / avg,
    avg_living_spend_cents: avg,
    closed_months_used: needed.length,
  };
}

export function netWorthDelta(
  points: Array<{ date: string; liquid_net_worth_cents: number }>,
  asOf: string,
): { delta_cents: number | null; delta_pct: number | null; window: "7d" | "since_first" | null } {
  if (points.length === 0) return { delta_cents: null, delta_pct: null, window: null };
  const ordered = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const latest = ordered.at(-1);
  if (!latest) return { delta_cents: null, delta_pct: null, window: null };
  const cutoff = addCalendarDays(asOf, -7);
  const aged = ordered.filter((point) => point.date <= cutoff);
  const baseline = aged.at(-1) ?? (ordered.length > 1 ? ordered[0] : null);
  if (!baseline || baseline.date === latest.date) {
    return { delta_cents: 0, delta_pct: 0, window: aged.at(-1) ? "7d" : ordered.length > 1 ? "since_first" : null };
  }
  const delta = latest.liquid_net_worth_cents - baseline.liquid_net_worth_cents;
  const pct = baseline.liquid_net_worth_cents === 0 ? null : (delta / baseline.liquid_net_worth_cents) * 100;
  return {
    delta_cents: delta,
    delta_pct: pct,
    window: aged.at(-1) ? "7d" : "since_first",
  };
}

export function lastSnapshotPerDay(
  snapshots: Array<{ asOfDate: string; liquidNetWorthCents: number; capturedAt: Date }>,
): Array<{ date: string; liquid_net_worth_cents: number }> {
  const latest = new Map<string, { date: string; liquid_net_worth_cents: number; capturedAt: number }>();
  for (const snap of snapshots) {
    const prev = latest.get(snap.asOfDate);
    const capturedAt = snap.capturedAt.getTime();
    if (!prev || capturedAt >= prev.capturedAt) {
      latest.set(snap.asOfDate, {
        date: snap.asOfDate,
        liquid_net_worth_cents: snap.liquidNetWorthCents,
        capturedAt,
      });
    }
  }
  return [...latest.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(({ date, liquid_net_worth_cents }) => ({ date, liquid_net_worth_cents }));
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return 0;
  if (sorted.length % 2 === 1) return sorted[mid] ?? 0;
  return Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
}

export function detectAnomalies(txs: NamedTxn[], windowStart: string, windowEnd: string): Anomaly[] {
  // Alerts look at charges only; a refund is never a spike, new merchant or duplicate.
  const posted = txs.filter((tx) => isLivingSpendTxn(tx) && isSpendCharge(tx));
  const inWindow = posted.filter((tx) => dateInInclusiveRange(tx.date, windowStart, windowEnd));
  const found: Anomaly[] = [];

  for (const tx of inWindow) {
    const lookbackStart = addCalendarDays(tx.date, -90);
    const peers = posted.filter(
      (other) =>
        other.id !== tx.id &&
        other.category === tx.category &&
        other.date >= lookbackStart &&
        other.date < tx.date,
    );
    if (peers.length >= 3 && tx.amountCents >= 5000) {
      const mid = median(peers.map((peer) => peer.amountCents));
      if (mid > 0 && tx.amountCents >= mid * 3) {
        found.push({
          id: `spike:${tx.id}`,
          kind: "spike",
          message: `${merchantLabel(tx)} is about ${Math.round(tx.amountCents / mid)}× the 90-day category median`,
          transaction_id: tx.id,
          date: tx.date,
          amount_cents: tx.amountCents,
        });
      }
    }

    const firstSeenStart = addCalendarDays(tx.date, -180);
    const seenBefore = posted.some(
      (other) =>
        other.id !== tx.id &&
        merchantKey(other) === merchantKey(tx) &&
        other.date >= firstSeenStart &&
        other.date < tx.date,
    );
    if (!seenBefore) {
      found.push({
        id: `new:${tx.id}`,
        kind: "new_merchant",
        message: `First time seeing ${merchantLabel(tx)}`,
        transaction_id: tx.id,
        date: tx.date,
        amount_cents: tx.amountCents,
      });
    }
  }

  const checked = new Set<string>();
  for (const tx of inWindow) {
    const key = merchantKey(tx);
    const twins = posted.filter(
      (other) =>
        other.id !== tx.id &&
        other.posted &&
        merchantKey(other) === key &&
        other.amountCents === tx.amountCents &&
        Math.abs(dateDiffDays(other.date, tx.date)) <= 2,
    );
    for (const twin of twins) {
      const pair = [tx.id, twin.id].sort().join(":");
      if (checked.has(pair)) continue;
      checked.add(pair);
      found.push({
        id: `dup:${pair}`,
        kind: "duplicate",
        message: `${merchantLabel(tx)} posted the same amount two days apart`,
        transaction_id: tx.id,
        date: tx.date,
        amount_cents: tx.amountCents,
      });
    }
  }

  const unique = new Map<string, Anomaly>();
  for (const row of found) unique.set(row.id, row);
  return [...unique.values()]
    .sort((a, b) => b.amount_cents - a.amount_cents || a.date.localeCompare(b.date))
    .slice(0, 5);
}

function dateDiffDays(a: string, b: string): number {
  const left = Date.parse(`${a}T00:00:00Z`);
  const right = Date.parse(`${b}T00:00:00Z`);
  return Math.round((left - right) / 86_400_000);
}
