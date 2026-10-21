import { getApp } from "@/bootstrap";
import { handleRouteError } from "../_lib/http";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const pending = params.get("pending");
    return Response.json(
      await getApp().listTransactions({
        month: params.get("month") ?? undefined,
        from: params.get("from") ?? undefined,
        to: params.get("to") ?? undefined,
        category: params.get("category") ?? undefined,
        q: params.get("q") ?? undefined,
        pending: pending === "1" ? true : pending === "0" ? false : undefined,
      }),
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
