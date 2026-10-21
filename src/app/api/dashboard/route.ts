import { getApp } from "@/bootstrap";
import { handleRouteError } from "../_lib/http";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const month = new URL(request.url).searchParams.get("month") ?? undefined;
    return Response.json(await getApp().getDashboard(month));
  } catch (err) {
    return handleRouteError(err);
  }
}
