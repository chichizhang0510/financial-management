import { getApp } from "@/bootstrap";
import { handleRouteError, jsonError } from "../../_lib/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { public_token?: string };
    if (!body.public_token) {
      return jsonError("invalid_public_token", "public_token is required.", 400);
    }
    const exchanged = await getApp().exchangePublicToken(body.public_token);
    const synced = await getApp().syncTransactions(exchanged.item_id);
    return Response.json({ ...exchanged, sync: synced });
  } catch (err) {
    return handleRouteError(err);
  }
}
