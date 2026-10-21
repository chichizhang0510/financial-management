import { ConfigError, NotFoundError, ValidationError } from "@/application/errors";

export function jsonError(error: string, message: string, status: number) {
  return Response.json({ error, message }, { status });
}

export function handleRouteError(err: unknown) {
  if (err instanceof ValidationError) {
    return jsonError(err.code, err.message, 400);
  }
  if (err instanceof NotFoundError) {
    return jsonError(err.code, err.message, 404);
  }
  if (err instanceof ConfigError) {
    return jsonError(err.code, err.message, 503);
  }
  const message = err instanceof Error ? err.message : "Something went wrong.";
  console.error(message);
  return jsonError("internal", "Something went wrong.", 500);
}
