import { isSpendCategory, type Category } from "./category";
import { dateInYearMonth } from "./month";

export type SpendTxn = {
  posted: boolean;
  excluded: boolean;
  date: string;
  category: Category | string;
  amountCents: number;
  obligationId?: string | null;
};

export function dateInInclusiveRange(isoDate: string, start: string, end: string): boolean {
  return isoDate >= start && isoDate <= end;
}

export function isSpendLike(tx: SpendTxn): boolean {
  return !tx.excluded && isSpendCategory(tx.category) && tx.amountCents > 0;
}

export function isPostedSpend(tx: SpendTxn): boolean {
  return tx.posted && isSpendLike(tx);
}

export function isLivingSpendTxn(tx: SpendTxn): boolean {
  return isSpendLike(tx) && !tx.obligationId;
}

export function countsAsSpend(tx: SpendTxn, yearMonth: string): boolean {
  return isSpendLike(tx) && dateInYearMonth(tx.date, yearMonth);
}

export function countsAsLivingSpend(tx: SpendTxn, yearMonth: string): boolean {
  return isLivingSpendTxn(tx) && dateInYearMonth(tx.date, yearMonth);
}

export function sumLivingSpendInRange(
  txs: SpendTxn[],
  start: string,
  end: string,
  category?: string,
): number {
  return txs
    .filter((tx) => isLivingSpendTxn(tx) && dateInInclusiveRange(tx.date, start, end))
    .filter((tx) => (category ? tx.category === category : true))
    .reduce((sum, tx) => sum + spendAmount(tx), 0);
}

export function spendAmount(tx: SpendTxn): number {
  return tx.amountCents;
}

export function sumLivingSpend(txs: SpendTxn[], yearMonth: string, category?: string): number {
  return txs
    .filter((tx) => countsAsLivingSpend(tx, yearMonth))
    .filter((tx) => (category ? tx.category === category : true))
    .reduce((sum, tx) => sum + spendAmount(tx), 0);
}

export function cashTotals(
  accounts: Array<{
    type: string;
    includeInCash: boolean;
    excluded: boolean;
    balanceCents: number;
  }>,
): { cashTotalCents: number; liquidNetWorthCents: number } {
  const cashTotalCents = accounts
    .filter((a) => a.includeInCash && !a.excluded)
    .reduce((sum, a) => sum + a.balanceCents, 0);
  const liabilities = accounts
    .filter((a) => a.type === "credit" && !a.excluded)
    .reduce((sum, a) => sum + a.balanceCents, 0);
  return { cashTotalCents, liquidNetWorthCents: cashTotalCents - liabilities };
}
