import { PrismaClient } from "@prisma/client";
import { ConfigError } from "@/application/errors";
import { openPrisma } from "./sqlite-session.mjs";

const globalForPrisma = globalThis as typeof globalThis & {
  prisma?: PrismaClient;
  prismaGeneration?: number;
  prismaReady?: boolean;
  prismaUrl?: string;
};

function hasRequiredModels(client: PrismaClient) {
  const row = client as PrismaClient & {
    merchantTag?: { findMany?: unknown };
    balanceSnapshot?: { findMany?: unknown };
    classificationAudit?: { findMany?: unknown };
  };
  return (
    typeof row.merchantTag?.findMany === "function" &&
    typeof row.balanceSnapshot?.findMany === "function" &&
    typeof row.classificationAudit?.findMany === "function"
  );
}

export function getPrismaGeneration() {
  return globalForPrisma.prismaGeneration ?? 0;
}

export async function initPrisma(databaseUrl = process.env.DATABASE_URL): Promise<PrismaClient> {
  if (!databaseUrl) throw new Error("DATABASE_URL is required");
  const current = globalForPrisma.prisma;
  if (current && globalForPrisma.prismaReady && globalForPrisma.prismaUrl === databaseUrl && hasRequiredModels(current)) {
    return current;
  }
  if (current) await current.$disconnect();

  const next = await openPrisma(PrismaClient, databaseUrl);
  if (!hasRequiredModels(next)) {
    await next.$disconnect();
    throw new ConfigError("prisma_stale", "Database client is stale. Restart npm run dev.");
  }
  globalForPrisma.prisma = next;
  globalForPrisma.prismaReady = true;
  globalForPrisma.prismaUrl = databaseUrl;
  globalForPrisma.prismaGeneration = (globalForPrisma.prismaGeneration ?? 0) + 1;
  console.log("sqlite busy_timeout=5000 connection_limit=1");
  return next;
}

export function getPrisma(): PrismaClient {
  const current = globalForPrisma.prisma;
  if (current && globalForPrisma.prismaReady && hasRequiredModels(current)) return current;
  throw new Error("SQLite client is not initialized");
}
