import { databasePathFromEnv } from "../../../operations/apply-operation.mjs";
import { handleFinanceRead } from "../../../operations/reads.mjs";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return read(request);
}

async function read(request: Request) {
  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key] = value;
  });
  const url = new URL(request.url);
  try {
    const result = handleFinanceRead({
      method: "GET",
      url: `${url.pathname}${url.search}`,
      headers,
      remoteAddress: "127.0.0.1",
      databasePath: databasePathFromEnv(),
    });
    return Response.json(result.body, { status: result.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Finance reads are not configured.";
    return Response.json({ code: "not_configured", message }, { status: 503 });
  }
}
