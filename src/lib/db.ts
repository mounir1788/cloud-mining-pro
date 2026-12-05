import { PrismaClient, Prisma } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

/**
 * Single PrismaClient per process (connection pool).
 * The pg session is forced to UTC so that DATE columns (reward days, snapshots)
 * are always interpreted as UTC calendar days.
 */
function createClient() {
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    options: "-c timezone=UTC",
    max: Number(process.env.DATABASE_POOL_SIZE ?? 10),
  });
  return new PrismaClient({ adapter });
}

const globalForPrisma = globalThis as unknown as { __cmpPrisma?: PrismaClient };

export const db: PrismaClient = globalForPrisma.__cmpPrisma ?? createClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.__cmpPrisma = db;

export type Db = PrismaClient;
export type Tx = Prisma.TransactionClient;
/** Either the root client or an interactive-transaction client. */
export type DbOrTx = PrismaClient | Prisma.TransactionClient;

export function isUniqueViolation(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
}

export { Prisma };
