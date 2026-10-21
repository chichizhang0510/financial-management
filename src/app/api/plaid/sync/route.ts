import { getApp } from "@/bootstrap";
import { handleRouteError } from "../../_lib/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    let itemId: string | undefined;
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body = (await request.json()) as { item_id?: string };
      itemId = body.item_id;
    }
    return Response.json(await getApp().syncTransactions(itemId));
  } catch (err) {
    return handleRouteError(err);
  }
}
