import type { DbOrTx } from "@/lib/db";
import { AppError } from "@/lib/errors";

export type RateLimitResult = { ok: boolean; count: number; retryAfterSec: number };

/**
 * Fixed-window counter stored in PostgreSQL, so limits hold across all app
 * instances and the worker. Atomic thanks to INSERT … ON CONFLICT.
 */
export async function hitRateLimit(db: DbOrTx, key: string, limit: number, windowSec: number): Promise<RateLimitResult> {
  const rows = await db.$queryRaw<{ count: number; windowStart: Date }[]>`
    INSERT INTO "rate_limits" ("key", "count", "windowStart") VALUES (${key}, 1, now())
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "rate_limits"."windowStart" < now() - (${windowSec}::int * interval '1 second')
                     THEN 1 ELSE "rate_limits"."count" + 1 END,
      "windowStart" = CASE WHEN "rate_limits"."windowStart" < now() - (${windowSec}::int * interval '1 second')
                     THEN now() ELSE "rate_limits"."windowStart" END
    RETURNING "count", "windowStart"`;
  const row = rows[0];
  const elapsed = Math.floor((Date.now() - new Date(row.windowStart).getTime()) / 1000);
  return { ok: row.count <= limit, count: row.count, retryAfterSec: Math.max(1, windowSec - elapsed) };
}

export async function enforceRateLimit(db: DbOrTx, key: string, limit: number, windowSec: number) {
  const r = await hitRateLimit(db, key, limit, windowSec);
  if (!r.ok) throw new AppError("RATE_LIMITED", "Too many requests", { retryAfter: r.retryAfterSec });
}

export async function resetRateLimit(db: DbOrTx, key: string) {
  await db.rateLimit.deleteMany({ where: { key } });
}

export async function purgeExpiredRateLimits(db: DbOrTx) {
  await db.rateLimit.deleteMany({ where: { windowStart: { lt: new Date(Date.now() - 86_400_000) } } });
}
