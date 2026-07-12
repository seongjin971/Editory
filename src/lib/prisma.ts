import "server-only";

import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  sqlitePragmas?: Promise<void>;
};

function createPrismaClient() {
  return new PrismaClient();
}

async function applySqlitePragmas(client: PrismaClient) {
  try {
    await client.$queryRawUnsafe("PRAGMA journal_mode=WAL;");
    await client.$queryRawUnsafe("PRAGMA busy_timeout=5000;");
  } catch (error) {
    console.warn(
      "SQLite 안전 설정을 적용하지 못했습니다.",
      error instanceof Error ? error.name : "UnknownError",
    );
  }
}

export const prisma =
  globalForPrisma.prisma ??
  createPrismaClient();

globalForPrisma.sqlitePragmas ??= applySqlitePragmas(prisma);

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
