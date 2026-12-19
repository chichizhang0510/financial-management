export const SQLITE_BUSY_TIMEOUT_MS = 5000;

export function withSqliteConnectionLimit(url) {
  if (!url || !url.startsWith("file:")) {
    throw new Error("SQLite DATABASE_URL must be a file: URL");
  }
  if (/[?&]connection_limit=/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}connection_limit=1`;
}

export async function openPrisma(PrismaClient, databaseUrl) {
  const client = new PrismaClient({ datasourceUrl: withSqliteConnectionLimit(databaseUrl) });
  const rows = await client.$queryRawUnsafe(`PRAGMA busy_timeout = ${SQLITE_BUSY_TIMEOUT_MS}`);
  const timeout = Number(rows[0]?.timeout ?? 0);
  if (timeout < SQLITE_BUSY_TIMEOUT_MS) {
    await client.$disconnect();
    throw new Error(`SQLite busy_timeout is ${timeout}`);
  }
  return client;
}
