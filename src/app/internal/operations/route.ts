import { databasePathFromEnv, handleOperationRequest } from "../../../operations/apply-operation.mjs";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key] = value;
  });
  try {
    const result = handleOperationRequest({
      headers,
      remoteAddress: "127.0.0.1",
      rawBody: await request.text(),
      databasePath: databasePathFromEnv(),
    });
    return Response.json(result.body, { status: result.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Finance operations are not configured.";
    return Response.json({ code: "not_configured", message }, { status: 503 });
  }
}
