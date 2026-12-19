export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { initPrisma } = await import("./adapters/db/prisma");
  await initPrisma();
}
