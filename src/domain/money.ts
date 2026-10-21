export function dollarsToCents(amount: number): number {
  return Math.round(amount * 100);
}

export function parseUsdToCents(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error("bad_amount");
  const parenNegative = /^\(.*\)$/.test(trimmed);
  const normalized = trimmed.replace(/[$,]/g, "").replace(/[()]/g, "");
  const value = Number(normalized);
  if (!Number.isFinite(value)) throw new Error("bad_amount");
  const cents = dollarsToCents(Math.abs(value));
  const negative = parenNegative || normalized.trim().startsWith("-") || value < 0;
  return negative ? -cents : cents;
}

export function formatUsd(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const remainder = abs % 100;
  return `${sign}$${dollars.toLocaleString("en-US")}.${remainder.toString().padStart(2, "0")}`;
}
