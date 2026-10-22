import { runDailyFinanceSync } from "@/application/run-daily-finance-sync";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const secret = process.env.FINANCE_CRON_SECRET;
  if (!secret) return Response.json({ message: "Daily sync endpoint is not configured." }, { status: 503 });
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (provided !== secret) return Response.json({ message: "Unauthorized." }, { status: 401 });
  try {
    const result = await runDailyFinanceSync();
    return Response.json({ ok: true, ...result });
  } catch (error) {
    console.error("[finance] Scheduled sync endpoint failed.", error);
    return Response.json({ message: "Daily sync failed." }, { status: 500 });
  }
}
