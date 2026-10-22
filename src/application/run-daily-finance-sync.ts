import { getApp } from "@/bootstrap";

/** The shared entry point for the daily balance job. */
export async function runDailyFinanceSync() {
  return getApp().syncTransactions();
}
