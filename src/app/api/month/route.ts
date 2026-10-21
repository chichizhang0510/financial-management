import { getApp } from "@/bootstrap";
import { handleRouteError } from "../_lib/http";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    return Response.json(
      await getApp().getMonthAnalysis({
        range: params.get("range") ?? undefined,
        month: params.get("month") ?? undefined,
      }),
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
