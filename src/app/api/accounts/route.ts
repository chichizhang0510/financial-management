import { getApp } from "@/bootstrap";
import { handleRouteError } from "../_lib/http";

export const runtime = "nodejs";

export async function GET() {
  try {
    return Response.json(await getApp().listAccounts());
  } catch (err) {
    return handleRouteError(err);
  }
}
