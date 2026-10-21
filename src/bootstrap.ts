import { createPrismaStore } from "@/adapters/db/repos";
import { getPrisma, getPrismaGeneration } from "@/adapters/db/prisma";
import { decryptToken, encryptToken } from "@/adapters/db/token-crypto";
import { createPlaidAdapter } from "@/adapters/plaid/client";
import { createApp } from "@/application/app";

let singleton: ReturnType<typeof createApp> | null = null;
let seenGeneration = -1;

export function getApp() {
  getPrisma();
  const generation = getPrismaGeneration();
  if (!singleton || seenGeneration !== generation) {
    singleton = createApp({
      store: createPrismaStore(getPrisma()),
      plaid: createPlaidAdapter(),
      encrypt: encryptToken,
      decrypt: decryptToken,
    });
    seenGeneration = generation;
  }
  return singleton;
}
