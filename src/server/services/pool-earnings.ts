import { z } from "zod";
import Decimal from "decimal.js";
import type { Db, DbOrTx, Tx } from "@/lib/db";
import { isUniqueViolation } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { dec, toDb, MONEY_DP, ZERO } from "@/lib/money";
import { addDaysUTC, isoDate, parseIsoDate, utcDay } from "@/lib/dates";
import { getSettings } from "./settings";
import { writeAudit, type Actor } from "./audit";

/**
 * LIVE MODE — actual farm earnings.
 *
 * One row per closed UTC day holds what the operator's farm really earned at the pool
 * (BTC), the BTC→USDT rate used to convert it, the maintenance fee and the farm's average
 * hashrate that day. The reward per TH/s is fixed when the row is recorded:
 *
 *   net      = BTC × rate × (1 − fee%)
 *   perTh    = net ÷ max(farm hashrate reported by the pool, hashrate entitled to that day)
 *
 * Using the larger denominator guarantees that the total distributed for a day can never
 * exceed what the farm actually earned (even on a day with downtime).
 */

const dec8 = z.string().trim().regex(/^\d{1,12}(\.\d{1,8})?$/, "invalid decimal");
export const poolEarningSchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  btcAmount: dec8,
  btcUsdtRate: dec8.refine((s) => Number(s) > 0, "must be > 0"),
  poolHashrateTh: z.string().trim().regex(/^\d{1,10}(\.\d{1,4})?$/),
  note: z.string().trim().max(300).optional().default(""),
});
export type PoolEarningInput = z.infer<typeof poolEarningSchema>;

/**
 * Hashrate entitled to `day`: ACTIVE contracts whose next unpaid day is on/before `day`
 * and that still have enough remaining days to reach it, plus contracts already paid for it.
 */
export async function entitledHashrate(db: DbOrTx, day: Date): Promise<Decimal> {
  const d = isoDate(day);
  const [pending] = await db.$queryRaw<{ s: string }[]>`
    SELECT COALESCE(SUM("hashrateTh"), 0)::text AS s FROM "user_mining_plans"
    WHERE "status" = 'ACTIVE' AND "nextRewardDate" <= ${d}::date
      AND ("durationDays" - "daysCredited") > (${d}::date - "nextRewardDate")`;
  const [paid] = await db.$queryRaw<{ s: string }[]>`
    SELECT COALESCE(SUM("hashrateTh"), 0)::text AS s FROM "simulated_rewards" WHERE "rewardDate" = ${d}::date`;
  return dec(pending.s).add(dec(paid.s));
}

export function computeDistribution(input: { btcAmount: string; btcUsdtRate: string; feePercent: string; poolHashrateTh: string; soldHashrateTh: Decimal | string }) {
  const gross = dec(input.btcAmount).mul(dec(input.btcUsdtRate)).toDecimalPlaces(MONEY_DP, Decimal.ROUND_DOWN);
  const net = gross.mul(dec(100).sub(dec(input.feePercent))).div(100).toDecimalPlaces(MONEY_DP, Decimal.ROUND_DOWN);
  const denominator = Decimal.max(dec(input.poolHashrateTh), dec(input.soldHashrateTh));
  const perTh = denominator.gt(0) ? net.div(denominator).toDecimalPlaces(MONEY_DP, Decimal.ROUND_DOWN) : ZERO;
  return { gross, net, perTh };
}

async function lockEarningsTable(tx: Tx) {
  // Serializes recording/deleting rows and the capacity checks that depend on them.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(724001)`;
}

export async function recordPoolEarning(db: Db, admin: Actor & { id: string }, raw: unknown, now: Date = new Date()) {
  const input = poolEarningSchema.parse(raw);
  const day = parseIsoDate(input.day);
  if (day.getTime() >= utcDay(now).getTime()) throw new AppError("DAY_NOT_CLOSED");
  const settings = await getSettings(db);
  try {
    return await db.$transaction(async (tx) => {
      await lockEarningsTable(tx);
      const existing = await tx.poolEarning.findUnique({ where: { day } });
      if (existing) throw new AppError("EARNINGS_EXIST");
      const sold = await entitledHashrate(tx, day);
      const feePercent = settings["live.maintenanceFeePercent"];
      const { gross, net, perTh } = computeDistribution({ ...input, feePercent, soldHashrateTh: sold });
      const row = await tx.poolEarning.create({
        data: {
          day,
          btcAmount: input.btcAmount,
          btcUsdtRate: input.btcUsdtRate,
          grossUsdt: toDb(gross),
          feePercent,
          netUsdt: toDb(net),
          poolHashrateTh: input.poolHashrateTh,
          soldHashrateTh: sold.toFixed(4),
          perThUsdt: toDb(perTh),
          source: "MANUAL",
          note: input.note || null,
          createdById: admin.id,
        },
      });
      await writeAudit(tx, admin, { action: "earnings.record", entityType: "pool_earning", entityId: row.id, after: { ...input, feePercent, net: toDb(net), perTh: toDb(perTh), soldHashrateTh: sold.toFixed(4) } });
      return row;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError("EARNINGS_EXIST");
    throw e;
  }
}

/** A row can be corrected (deleted and re-entered) only while nothing was paid from it. */
export async function deletePoolEarning(db: Db, admin: Actor & { id: string }, id: string) {
  return db.$transaction(async (tx) => {
    await lockEarningsTable(tx);
    const row = await tx.poolEarning.findUnique({ where: { id } });
    if (!row) throw new AppError("NOT_FOUND");
    const paid = await tx.simulatedReward.count({ where: { rewardDate: row.day } });
    if (paid > 0) throw new AppError("EARNINGS_DISTRIBUTED");
    await tx.poolEarning.delete({ where: { id } });
    await writeAudit(tx, admin, { action: "earnings.delete", entityType: "pool_earning", entityId: id, before: row });
  });
}

export async function listPoolEarnings(db: DbOrTx, take = 60) {
  const rows = await db.poolEarning.findMany({ orderBy: { day: "desc" }, take });
  if (rows.length === 0) return [];
  const paid = await db.simulatedReward.groupBy({
    by: ["rewardDate"],
    where: { rewardDate: { in: rows.map((r) => r.day) } },
    _sum: { amount: true },
    _count: { _all: true },
  });
  const byDay = new Map(paid.map((p) => [isoDate(p.rewardDate), p]));
  return rows.map((r) => {
    const p = byDay.get(isoDate(r.day));
    return { ...r, distributed: toDb(p?._sum.amount ?? 0), rewardsCount: p?._count._all ?? 0 };
  });
}

/** Average reward per TH/s over the last `days` recorded days (null when there is no history). */
export async function averagePerTh(db: DbOrTx, days = 7): Promise<string | null> {
  const rows = await db.poolEarning.findMany({ orderBy: { day: "desc" }, take: days, select: { perThUsdt: true } });
  if (rows.length === 0) return null;
  return toDb(rows.reduce((a, r) => a.add(dec(r.perThUsdt)), ZERO).div(rows.length));
}

/** Hashrate currently committed to customers (active or paused contracts). */
export async function committedHashrate(db: DbOrTx): Promise<Decimal> {
  const [r] = await db.$queryRaw<{ s: string }[]>`
    SELECT COALESCE(SUM("hashrateTh"), 0)::text AS s FROM "user_mining_plans" WHERE "status" IN ('ACTIVE', 'PAUSED')`;
  return dec(r.s);
}

export async function capacityStatus(db: DbOrTx, now: Date = new Date()) {
  const settings = await getSettings(db);
  const capacity = dec(settings["live.farmCapacityTh"]);
  const committed = await committedHashrate(db);
  const recent = await db.poolEarning.findMany({
    where: { day: { gte: addDaysUTC(utcDay(now), -7) } },
    select: { poolHashrateTh: true },
  });
  const avgPool = recent.length ? recent.reduce((a, r) => a.add(dec(r.poolHashrateTh)), ZERO).div(recent.length) : null;
  const available = Decimal.max(capacity.sub(committed), 0);
  return {
    capacityTh: capacity.toFixed(4),
    committedTh: committed.toFixed(4),
    availableTh: available.toFixed(4),
    avgPoolHashrate7d: avgPool ? avgPool.toFixed(4) : null,
    feePercent: settings["live.maintenanceFeePercent"],
  };
}

/**
 * Live mode, fixed payouts: a contract pays a fixed USDT amount per TH/s per day, set at
 * purchase. New contracts are sold only while the farm's ACTUAL recent earnings per TH/s
 * (average of the last 7 recorded days) cover that fixed rate, so promised payouts are backed
 * by real mining output and never by other customers' deposits. No recorded day → no sale.
 */
export async function isRateCovered(db: DbOrTx, fixedRatePerTh: string): Promise<boolean> {
  const avg = await averagePerTh(db);
  return avg !== null && dec(avg).gte(dec(fixedRatePerTh));
}

/**
 * Live mode: refuses a new contract when it would exceed the farm's real capacity.
 * Must run inside the activation transaction; takes a global lock so two concurrent
 * buyers can never oversell the last terahashes.
 */
export async function assertCapacity(tx: Tx, hashrateTh: string): Promise<boolean> {
  await lockEarningsTable(tx);
  const settings = await getSettings(tx);
  const committed = await committedHashrate(tx);
  return committed.add(dec(hashrateTh)).lte(dec(settings["live.farmCapacityTh"]));
}
