import { getApp } from "@/bootstrap";
import { handleRouteError, jsonError } from "../../_lib/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { item_id?: string };
    if (!body.item_id) return jsonError("invalid_item", "item_id is required.", 400);
    return Response.json(await getApp().disconnectItem(body.item_id));
  } catch (err) {
    return handleRouteError(err);
  }
}
