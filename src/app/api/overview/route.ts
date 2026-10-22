import { getApp } from "@/bootstrap";
import { handleRouteError } from "../_lib/http";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    return Response.json(
      await getApp().getOverview({
        range: params.get("range") ?? undefined,
        from: params.get("from") ?? undefined,
        to: params.get("to") ?? undefined,
      }),
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
