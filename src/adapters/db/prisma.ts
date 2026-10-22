import { PrismaClient } from "@prisma/client";
import { ConfigError } from "@/application/errors";

const globalForPrisma = globalThis as typeof globalThis & {
  prisma?: PrismaClient;
  prismaGeneration?: number;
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

export function getPrisma(): PrismaClient {
  const current = globalForPrisma.prisma;
  if (current && hasRequiredModels(current)) return current;
  if (current) void current.$disconnect();

  const next = new PrismaClient();
  globalForPrisma.prisma = next;
  globalForPrisma.prismaGeneration = (globalForPrisma.prismaGeneration ?? 0) + 1;

  if (!hasRequiredModels(next)) {
    throw new ConfigError("prisma_stale", "Database client is stale. Restart npm run dev.");
  }
  return next;
}
