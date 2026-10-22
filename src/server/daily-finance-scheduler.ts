type SchedulerState = { timer: ReturnType<typeof setInterval> | null; running: boolean; completedDate: string | null };
const schedulerKey = Symbol.for("finance.daily-scheduler");

function state(): SchedulerState {
  const host = globalThis as typeof globalThis & { [schedulerKey]?: SchedulerState };
  host[schedulerKey] ??= { timer: null, running: false, completedDate: null };
  return host[schedulerKey];
}

function losAngelesNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((value) => value.type === type)?.value ?? "";
  return { date: `${part("year")}-${part("month")}-${part("day")}`, hour: Number(part("hour")) };
}

async function tryRunDailySync(runSync: () => Promise<unknown>) {
  const current = state();
  const now = losAngelesNow();
  if (current.running || current.completedDate === now.date || now.hour !== 0) return;
  current.running = true;
  try {
    await runSync();
    current.completedDate = now.date;
    console.info(`[finance] Daily sync completed for ${now.date}.`);
  } catch (error) {
    // Keep this date open so the next five-minute tick during midnight hour retries.
    console.error("[finance] Daily sync failed; it will retry during the current midnight hour.", error);
  } finally {
    current.running = false;
  }
}

/** Starts one in-process job at 00:00 America/Los_Angeles, with retry on failure. */
export function startDailyFinanceScheduler(runSync: () => Promise<unknown>) {
  if (process.env.FINANCE_DAILY_SYNC_ENABLED !== "true") return;
  const current = state();
  if (current.timer) return;
  void tryRunDailySync(runSync);
  current.timer = setInterval(() => void tryRunDailySync(runSync), 5 * 60 * 1000);
}
