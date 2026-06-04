import { PrismaClient } from "@prisma/client";

/* Single PrismaClient across hot reloads in dev (Next.js would otherwise
 * open a new connection on every change and exhaust the pool). */

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ?? new PrismaClient({ log: ["warn", "error"] });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
