const TIME_ZONE = "America/Los_Angeles";

export type YearMonth = `${number}-${string}`;

export function todayInLosAngeles(now = new Date()): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  return { year, month, day };
}

export function currentYearMonth(now = new Date()): YearMonth {
  const { year, month } = todayInLosAngeles(now);
  return toYearMonth(year, month);
}

export function toYearMonth(year: number, month: number): YearMonth {
  return `${year}-${String(month).padStart(2, "0")}` as YearMonth;
}

export function parseYearMonth(value: string): { year: number; month: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) throw new Error(`invalid year_month: ${value}`);
  return { year: Number(match[1]), month: Number(match[2]) };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function elapsedDays(yearMonth: string, now = new Date()): number {
  const { year, month } = parseYearMonth(yearMonth);
  const today = todayInLosAngeles(now);
  const dim = daysInMonth(year, month);
  if (today.year !== year || today.month !== month) return dim;
  return Math.min(Math.max(today.day, 1), dim);
}

export function dateInYearMonth(isoDate: string, yearMonth: string): boolean {
  return isoDate.startsWith(`${yearMonth}-`);
}

export function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function todayIsoDate(now = new Date()): string {
  const { year, month, day } = todayInLosAngeles(now);
  return toIsoDate(year, month, day);
}

export function parseIsoDate(value: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error(`invalid iso date: ${value}`);
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

export function addCalendarDays(isoDate: string, delta: number): string {
  const { year, month, day } = parseIsoDate(isoDate);
  const date = new Date(Date.UTC(year, month - 1, day + delta));
  return date.toISOString().slice(0, 10);
}

export function shiftYearMonth(yearMonth: YearMonth, delta: number): YearMonth {
  const { year, month } = parseYearMonth(yearMonth);
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  return toYearMonth(date.getUTCFullYear(), date.getUTCMonth() + 1);
}

export function lastClosedYearMonths(now = new Date(), count = 3): YearMonth[] {
  const current = currentYearMonth(now);
  const months: YearMonth[] = [];
  for (let i = count; i >= 1; i -= 1) {
    months.push(shiftYearMonth(current, -i));
  }
  return months;
}

export function monthDateRange(yearMonth: string, endDay?: number): { start: string; end: string } {
  const { year, month } = parseYearMonth(yearMonth);
  const last = daysInMonth(year, month);
  const clamped = Math.min(Math.max(endDay ?? last, 1), last);
  return { start: `${yearMonth}-01`, end: toIsoDate(year, month, clamped) };
}

export type AnalysisRange = "this_month" | "last_30" | "last_90";

export function parseAnalysisRange(value?: string | null): AnalysisRange {
  if (value === "last_30" || value === "last_90" || value === "this_month") return value;
  return "this_month";
}

export function resolveAnalysisWindow(
  range: AnalysisRange,
  now = new Date(),
  monthOverride?: string,
): { start: string; end: string; priorStart: string; priorEnd: string; yearMonth: YearMonth } {
  const today = todayInLosAngeles(now);
  const todayIso = toIsoDate(today.year, today.month, today.day);

  if (range === "this_month") {
    const yearMonth = (monthOverride ? monthOverride : currentYearMonth(now)) as YearMonth;
    parseYearMonth(yearMonth);
    const { year, month } = parseYearMonth(yearMonth);
    const inCurrent = today.year === year && today.month === month;
    const end = inCurrent ? todayIso : toIsoDate(year, month, daysInMonth(year, month));
    const start = `${yearMonth}-01`;
    const priorMonth = shiftYearMonth(yearMonth, -1);
    const elapsed = Number(end.slice(-2));
    const prior = monthDateRange(priorMonth, elapsed);
    return { start, end, priorStart: prior.start, priorEnd: prior.end, yearMonth };
  }

  const days = range === "last_30" ? 30 : 90;
  const end = todayIso;
  const start = addCalendarDays(end, -(days - 1));
  const priorEnd = addCalendarDays(start, -1);
  const priorStart = addCalendarDays(priorEnd, -(days - 1));
  return { start, end, priorStart, priorEnd, yearMonth: currentYearMonth(now) };
}
