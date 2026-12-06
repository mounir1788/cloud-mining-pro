import type { Db, DbOrTx } from "@/lib/db";
import { isUniqueViolation } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { computeDailyReward, dec, toDb, ZERO, type Money } from "@/lib/money";
import { addDaysUTC, fractionOfUtcDay, isoDate, lastClosedDay, parseIsoDate, utcDay } from "@/lib/dates";
import { postLedgerEntry } from "./ledger";
import { getSettings, updateSetting } from "./settings";
import { logSystem, writeAudit, SYSTEM_ACTOR, type Actor } from "./audit";
import { notify } from "./notifications";
import { purgeExpiredRateLimits } from "./rate-limit";
import { isLiveMode } from "@/lib/mode";


export type RunTrigger = "SCHEDULER" | "ADMIN" | "CRON_API" | "TEST" | "CLI";

export type RunSummary = {
  runId: string;
  status: "SUCCESS" | "SKIPPED" | "FAILED";
  targetDate: string;
  contractsSeen: number;
  rewardsCreated: number;
  rewardsSkipped: number;
  totalAmount: string;
  error?: string;
};

type ContractRow = {
  id: string;
  userId: string;
  planName: string;
  status: string;
  nextRewardDate: string;
  daysCredited: number;
  durationDays: number;
  hashrateTh: string;
  dailyRewardPerTh: string;
};

/**
 * Credits ONE simulated reward day for one contract, inside its own transaction.
 * Safe under concurrency and re-runs:
 *   - the contract row is locked FOR UPDATE and re-checked,
 *   - simulated_rewards has UNIQUE(userMiningPlanId, rewardDate),
 *   - the ledger entry has a deterministic idempotency key.
 */
async function creditNextDay(
  db: Db,
  contractId: string,
  targetDate: Date,
  multiplier: string,
  runId: string,
  now: Date,
  live: boolean,
): Promise<{ state: "credited" | "done" | "duplicate" | "waiting"; amount?: Money }> {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<ContractRow[]>`
      SELECT "id", "userId", "planName", "status"::text AS "status", "nextRewardDate"::text AS "nextRewardDate",
             "daysCredited", "durationDays", "hashrateTh"::text AS "hashrateTh", "dailyRewardPerTh"::text AS "dailyRewardPerTh"
      FROM "user_mining_plans" WHERE "id" = ${contractId} FOR UPDATE`;
    const c = rows[0];
    if (!c || c.status !== "ACTIVE" || c.daysCredited >= c.durationDays) return { state: "done" as const };
    const day = parseIsoDate(c.nextRewardDate);
    if (day.getTime() > targetDate.getTime()) return { state: "done" as const };

    const existing = await tx.simulatedReward.findUnique({
      where: { userMiningPlanId_rewardDate: { userMiningPlanId: c.id, rewardDate: day } },
    });
    if (existing) {
      // Already credited (should not happen thanks to the lock) — just advance the cursor.
      await tx.userMiningPlan.update({ where: { id: c.id }, data: { nextRewardDate: addDaysUTC(day, 1) } });
      return { state: "duplicate" as const };
    }

    // Simulation: formula. Live: the contract's FIXED payout per TH/s (set at purchase), paid
    // only for a day whose farm result has been recorded — a day without a recorded pool result
    // is never paid (the contract waits for it).
    const rate = c.dailyRewardPerTh;
    let mult = multiplier;
    if (live) {
      const earning = await tx.poolEarning.findUnique({ where: { day }, select: { id: true } });
      if (!earning) return { state: "waiting" as const };
      mult = "1";
    }
    const amount = computeDailyReward(c.hashrateTh, rate, mult);
    const { entry, created } = await postLedgerEntry(tx, {
      userId: c.userId,
      type: "REWARD",
      amount,
      idempotencyKey: `reward:${c.id}:${isoDate(day)}`,
      referenceType: "user_mining_plan",
      referenceId: c.id,
      description: live ? `Mining payout for ${isoDate(day)} (UTC): fixed contract rate` : `Simulated mining reward for ${isoDate(day)} (UTC)`,
      at: day,
    });
    if (!created) {
      await tx.userMiningPlan.update({ where: { id: c.id }, data: { nextRewardDate: addDaysUTC(day, 1) } });
      return { state: "duplicate" as const };
    }
    await tx.simulatedReward.create({
      data: {
        userMiningPlanId: c.id,
        userId: c.userId,
        rewardDate: day,
        amount: toDb(amount),
        hashrateTh: c.hashrateTh,
        ratePerTh: rate,
        multiplier: mult,
        ledgerEntryId: entry.id,
        runId,
      },
    });
    const daysCredited = c.daysCredited + 1;
    const completed = daysCredited >= c.durationDays;
    await tx.userMiningPlan.update({
      where: { id: c.id },
      data: {
        daysCredited,
        nextRewardDate: addDaysUTC(day, 1),
        totalRewarded: { increment: toDb(amount) },
        ...(completed ? { status: "COMPLETED" as const, completedAt: now } : {}),
      },
    });
    if (completed) await notify(tx, c.userId, "notif.planCompleted", { plan: c.planName });
    return { state: "credited" as const, amount };
  });
}

/**
 * Simulation engine entry point (scheduler, admin button, cron API, CLI, tests).
 * Credits every closed UTC day not yet credited for every ACTIVE contract.
 */
export async function runSimulation(
  db: Db,
  opts: { trigger: RunTrigger; now?: Date; actor?: Actor; contractId?: string } ,
): Promise<RunSummary> {
  const now = opts.now ?? new Date();
  const target = lastClosedDay(now);
  const settings = await getSettings(db);
  const run = await db.simulationRun.create({
    data: { trigger: opts.trigger, targetDate: target, triggeredById: opts.actor?.id ?? null },
  });
  const summary: RunSummary = {
    runId: run.id,
    status: "SUCCESS",
    targetDate: isoDate(target),
    contractsSeen: 0,
    rewardsCreated: 0,
    rewardsSkipped: 0,
    totalAmount: "0",
  };

  if (settings["simulation.paused"]) {
    summary.status = "SKIPPED";
    await db.simulationRun.update({ where: { id: run.id }, data: { status: "SKIPPED", finishedAt: new Date() } });
    return summary;
  }

  const multiplier = settings["simulation.rewardMultiplier"];
  const live = isLiveMode();
  let total = ZERO;
  try {
    let cursor: string | undefined;
    for (;;) {
      const batch = await db.userMiningPlan.findMany({
        where: {
          status: "ACTIVE",
          nextRewardDate: { lte: target },
          ...(opts.contractId ? { id: opts.contractId } : cursor ? { id: { gt: cursor } } : {}),
        },
        orderBy: { id: "asc" },
        take: 200,
        select: { id: true },
      });
      if (batch.length === 0) break;
      for (const { id } of batch) {
        summary.contractsSeen++;
        for (let guard = 0; guard < 4000; guard++) {
          let r;
          try {
            r = await creditNextDay(db, id, target, multiplier, run.id, now, live);
          } catch (e) {
            if (isUniqueViolation(e)) { summary.rewardsSkipped++; continue; } // lost a race: re-check
            throw e;
          }
          if (r.state === "done" || r.state === "waiting") break;
          if (r.state === "duplicate") { summary.rewardsSkipped++; continue; }
          summary.rewardsCreated++;
          total = total.add(r.amount!);
        }
      }
      cursor = batch[batch.length - 1].id;
      if (opts.contractId) break;
    }

    await takeBalanceSnapshots(db, utcDay(now));
    await purgeExpiredRateLimits(db);
    summary.totalAmount = toDb(total);
    await db.simulationRun.update({
      where: { id: run.id },
      data: {
        status: "SUCCESS",
        finishedAt: new Date(),
        contractsSeen: summary.contractsSeen,
        rewardsCreated: summary.rewardsCreated,
        rewardsSkipped: summary.rewardsSkipped,
        totalAmount: summary.totalAmount,
      },
    });
    if (summary.rewardsCreated > 0 || opts.trigger === "ADMIN") {
      await logSystem(db, "INFO", "simulation", live ? `Run ${opts.trigger}: ${summary.rewardsCreated} rewards credited from recorded pool earnings (${summary.totalAmount} USDT) up to ${summary.targetDate}` : `Run ${opts.trigger}: ${summary.rewardsCreated} simulated rewards credited (${summary.totalAmount} demo USDT) up to ${summary.targetDate}`, summary);
    }
    return summary;
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    summary.status = "FAILED";
    summary.error = error;
    summary.totalAmount = toDb(total);
    await db.simulationRun.update({
      where: { id: run.id },
      data: { status: "FAILED", finishedAt: new Date(), error: error.slice(0, 2000), rewardsCreated: summary.rewardsCreated, totalAmount: summary.totalAmount },
    });
    await logSystem(db, "ERROR", "simulation", `Run ${opts.trigger} failed: ${error}`, { runId: run.id });
    return summary;
  }
}

/** Upserts today's balance snapshot for every wallet (feeds history charts). */
export async function takeBalanceSnapshots(db: DbOrTx, day: Date) {
  await db.$executeRaw`
    INSERT INTO "balance_snapshots" ("id", "userId", "snapshotDate", "availableBalance", "lockedBalance", "totalRewards", "createdAt", "updatedAt")
    SELECT gen_random_uuid()::text, w."userId", ${isoDate(day)}::date, w."availableBalance", w."lockedBalance", w."totalRewards", now(), now()
    FROM "virtual_wallets" w
    ON CONFLICT ("userId", "snapshotDate") DO UPDATE SET
      "availableBalance" = EXCLUDED."availableBalance",
      "lockedBalance" = EXCLUDED."lockedBalance",
      "totalRewards" = EXCLUDED."totalRewards",
      "updatedAt" = now()`;
}

/**
 * Global pause/resume. Before pausing, every closed day is credited.
 * On resume, contracts skip the paused days (their end date is pushed back),
 * so each contract still yields exactly `durationDays` simulated rewards.
 */
export async function setSimulationPaused(db: Db, paused: boolean, actor: Actor, now: Date = new Date()) {
  const settings = await getSettings(db);
  if (settings["simulation.paused"] === paused) return;
  if (paused) {
    await runSimulation(db, { trigger: "ADMIN", now, actor });
    await updateSetting(db, "simulation.paused", true, actor);
    await logSystem(db, "WARN", "simulation", "Simulation PAUSED by administrator", { actor: actor.email });
  } else {
    await db.$transaction(async (tx) => {
      await updateSetting(tx, "simulation.paused", false, actor);
      // Live mode: pausing only delays payouts of real earnings; no day is skipped.
      if (isLiveMode()) return;
      await tx.$executeRaw`
        UPDATE "user_mining_plans" SET "nextRewardDate" = GREATEST("nextRewardDate", ${isoDate(now)}::date), "updatedAt" = now()
        WHERE "status" = 'ACTIVE'`;
    });
    await logSystem(db, "INFO", "simulation", "Simulation RESUMED by administrator", { actor: actor.email });
  }
}

export async function pauseContract(db: Db, admin: Actor, contractId: string, now: Date = new Date()) {
  const c = await db.userMiningPlan.findUnique({ where: { id: contractId } });
  if (!c) throw new AppError("NOT_FOUND");
  if (c.status !== "ACTIVE") throw new AppError("INVALID_STATUS");
  await runSimulation(db, { trigger: "ADMIN", now, actor: admin, contractId });
  const res = await db.userMiningPlan.updateMany({ where: { id: contractId, status: "ACTIVE" }, data: { status: "PAUSED", pausedAt: now } });
  if (res.count === 0) throw new AppError("INVALID_STATUS");
  await writeAudit(db, admin, { action: "contract.pause", entityType: "user_mining_plan", entityId: contractId, before: { status: "ACTIVE" }, after: { status: "PAUSED" } });
  await notify(db, c.userId, "notif.planPaused", { plan: c.planName });
}

export async function resumeContract(db: Db, admin: Actor, contractId: string, now: Date = new Date()) {
  const c = await db.userMiningPlan.findUnique({ where: { id: contractId } });
  if (!c) throw new AppError("NOT_FOUND");
  if (c.status !== "PAUSED") throw new AppError("INVALID_STATUS");
  const today = utcDay(now);
  const next = c.nextRewardDate.getTime() > today.getTime() ? c.nextRewardDate : today;
  const res = await db.userMiningPlan.updateMany({ where: { id: contractId, status: "PAUSED" }, data: { status: "ACTIVE", pausedAt: null, nextRewardDate: next } });
  if (res.count === 0) throw new AppError("INVALID_STATUS");
  await writeAudit(db, admin, { action: "contract.resume", entityType: "user_mining_plan", entityId: contractId, before: { status: "PAUSED" }, after: { status: "ACTIVE", nextRewardDate: isoDate(next) } });
  await notify(db, c.userId, "notif.planResumed", { plan: c.planName });
}

export async function listRuns(db: DbOrTx, take = 30) {
  return db.simulationRun.findMany({ orderBy: { startedAt: "desc" }, take });
}

/**
 * Dashboard view of a user's simulated mining. `accruingToday` is a display-only
 * estimate of today's not-yet-credited reward; balances never depend on it.
 */
export async function getMiningOverview(db: DbOrTx, userId: string, now: Date = new Date()) {
  const [settings, contracts, rewardsAgg] = await Promise.all([
    getSettings(db),
    db.userMiningPlan.findMany({ where: { userId, status: { in: ["ACTIVE", "PAUSED"] } }, orderBy: { activatedAt: "desc" } }),
    db.simulatedReward.aggregate({ where: { userId }, _sum: { amount: true } }),
  ]);
  const live = isLiveMode();
  // Live: each contract pays its fixed rate per TH/s (set at purchase).
  const rateOf = (c: { dailyRewardPerTh: { toString(): string } }) => c.dailyRewardPerTh;
  const multiplier = live ? "1" : settings["simulation.rewardMultiplier"];
  const paused = settings["simulation.paused"];
  const today = utcDay(now);
  let hashrate = ZERO;
  let daily = ZERO;
  for (const c of contracts) {
    if (c.status !== "ACTIVE") continue;
    hashrate = hashrate.add(dec(c.hashrateTh));
    if (c.nextRewardDate.getTime() <= today.getTime()) daily = daily.add(computeDailyReward(c.hashrateTh, rateOf(c), multiplier));
  }
  const status: "RUNNING" | "PAUSED" | "IDLE" = paused ? "PAUSED" : contracts.some((c) => c.status === "ACTIVE") ? "RUNNING" : contracts.length ? "PAUSED" : "IDLE";
  const fraction = fractionOfUtcDay(now);
  return {
    status,
    globalPaused: paused,
    hashrateTh: hashrate.toFixed(4),
    dailyReward: toDb(daily),
    // Live: a day is paid once its farm result is recorded — nothing is shown as accruing.
    accruingToday: status === "RUNNING" && !live ? toDb(daily.mul(fraction)) : "0.00000000",
    live,
    estimateAvailable: true,
    dayFraction: fraction,
    accumulated: toDb(rewardsAgg._sum.amount ?? 0),
    multiplier,
    activeContracts: contracts.map((c) => ({
      id: c.id,
      planName: c.planName,
      status: c.status,
      hashrateTh: c.hashrateTh.toString(),
      daysCredited: c.daysCredited,
      durationDays: c.durationDays,
      totalRewarded: c.totalRewarded.toString(),
      dailyReward: toDb(computeDailyReward(c.hashrateTh, rateOf(c), multiplier)),
      activatedAt: c.activatedAt.toISOString(),
      nextRewardDate: isoDate(c.nextRewardDate),
    })),
    serverTime: now.toISOString(),
  };
}

export { SYSTEM_ACTOR };
