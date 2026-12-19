import { createServer } from "node:http";
import { databasePathFromEnv, handleOperationRequest } from "./apply-operation.mjs";
import { handleFinanceRead } from "./reads.mjs";

const port = Number(process.env.PORT ?? 0);

function headerMap(request) {
  const headers = {};
  for (const [key, value] of Object.entries(request.headers)) headers[key] = Array.isArray(value) ? value.join(",") : value ?? "";
  return headers;
}

function remoteAddress(request) {
  const address = request.socket.remoteAddress;
  return address === "::ffff:127.0.0.1" ? "127.0.0.1" : address;
}

const server = createServer((request, response) => {
  const chunks = [];
  request.on("data", (chunk) => chunks.push(chunk));
  request.on("end", () => {
    let result;
    try {
      const headers = headerMap(request);
      const remote = remoteAddress(request);
      const databasePath = databasePathFromEnv();
      const path = (request.url ?? "").split("?")[0];
      if (request.method === "POST" && path === "/internal/operations") {
        result = handleOperationRequest({
          headers,
          remoteAddress: remote,
          rawBody: Buffer.concat(chunks).toString("utf8"),
          databasePath,
        });
      } else if (request.method === "GET") {
        result = handleFinanceRead({ method: "GET", url: request.url ?? "/", headers, remoteAddress: remote, databasePath });
      } else {
        result = { status: 404, body: { code: "not_found", message: "Not found" } };
      }
    } catch (error) {
      result = { status: 503, body: { code: "not_configured", message: error instanceof Error ? error.message : "Finance operations are not configured." } };
    }
    response.writeHead(result.status, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify(result.body));
  });
});

server.listen(port, "127.0.0.1", () => {
  const address = server.address();
  console.log(`PORT=${address.port}`);
});
