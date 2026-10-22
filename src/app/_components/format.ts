export function formatCompactUsd(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents) / 100;
  if (abs >= 10000) return `${sign}$${(abs / 1000).toFixed(abs >= 100000 ? 0 : 1)}K`;
  if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(1)}K`;
  if (abs >= 100) return `${sign}$${Math.round(abs)}`;
  return formatUsd(cents);
}

export function formatUsd(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const remainder = abs % 100;
  return `${sign}$${dollars.toLocaleString("en-US")}.${remainder.toString().padStart(2, "0")}`;
}

export function formatSignedUsd(cents: number): string {
  if (cents === 0) return formatUsd(0);
  const sign = cents > 0 ? "+" : "−";
  return `${sign}${formatUsd(Math.abs(cents))}`;
}

export function formatPct(value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) return null;
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toFixed(1)}%`;
}

export function deltaClass(cents: number | null): "delta-up" | "delta-down" | "" {
  if (cents == null || cents === 0) return "";
  return cents > 0 ? "delta-up" : "delta-down";
}

export function spendDeltaClass(cents: number | null): "delta-up" | "delta-down" | "" {
  if (cents == null || cents === 0) return "";
  return cents > 0 ? "delta-down" : "delta-up";
}

export function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  if (!year || !month || !day) return isoDate;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

const CATEGORY_LABELS: Record<string, string> = {
  housing: "住房",
  groceries: "买菜",
  dining: "餐饮",
  transport: "交通",
  subscriptions: "订阅",
  shopping: "购物",
  education: "教育",
  entertainment: "娱乐",
  medical: "医疗",
  other: "其他",
  people: "Zelle / 个人",
  unconfirmed: "未确认",
  income: "收入",
  transfer: "转账",
  credit_card_payment: "还信用卡",
  savings_transfer: "转入储蓄",
};

export function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category;
}
