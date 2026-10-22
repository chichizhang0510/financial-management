import { getApp } from "@/bootstrap";
import { handleRouteError } from "../../_lib/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { transaction_ids?: string[] };
    return Response.json(
      await getApp().requestClassificationSuggestions({ transaction_ids: body.transaction_ids ?? [] }),
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
