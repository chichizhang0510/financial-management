import { handleOperationRequest } from "../../src/operations/apply-operation.mjs";
import { describe, expect, it } from "vitest";

describe("finance internal operations", () => {
  it("rejects a request without the shared secret", () => {
    process.env.LIFEOS_INTERNAL_SECRET = "test-secret";
    const result = handleOperationRequest({
      headers: { host: "127.0.0.1" },
      remoteAddress: "127.0.0.1",
      rawBody: "{}",
      databasePath: "/nonexistent/lifeos.db",
    });
    expect(result.status).toBe(401);
    expect(result.body.code).toBe("unauthorized");
  });
});
