import { getApp } from "@/bootstrap";
import { handleRouteError } from "../../_lib/http";

export const runtime = "nodejs";

/** Run "unconfirmed" rows through LifeOS Core again. Body: { include_answered?: boolean, limit?: number } */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { include_answered?: boolean; limit?: number };
    return Response.json(
      await getApp().autoClassifyUnconfirmed({ includeAnswered: body.include_answered === true, limit: body.limit }),
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
