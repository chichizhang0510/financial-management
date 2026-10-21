import { getApp } from "@/bootstrap";
import { handleRouteError } from "../../_lib/http";

export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as { category?: string };
    return Response.json(await getApp().setTransactionCategory(id, body.category ?? ""));
  } catch (err) {
    return handleRouteError(err);
  }
}
