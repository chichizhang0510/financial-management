import { getApp } from "@/bootstrap";
import { handleRouteError } from "../../_lib/http";

export const runtime = "nodejs";

export async function POST() {
  try {
    return Response.json(await getApp().createLinkToken());
  } catch (err) {
    return handleRouteError(err);
  }
}
