import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createPrismaClient(): PrismaClient {
  const client = new PrismaClient({
    log: process.env.PRISMA_LOG === "query" ? ["query", "warn", "error"] : ["warn", "error"],
  });

  // Enable WAL mode, busy timeout, and foreign key enforcement on SQLite connection
  void client.$queryRawUnsafe("PRAGMA journal_mode = WAL;")
    .then(() => client.$queryRawUnsafe("PRAGMA busy_timeout = 15000;"))
    .then(() => client.$queryRawUnsafe("PRAGMA foreign_keys = ON;"))
    .catch((err) => {
      console.warn("[db] Failed to set SQLite pragmas:", err);
    });

  return client;
}

export const prisma: PrismaClient =
  globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

