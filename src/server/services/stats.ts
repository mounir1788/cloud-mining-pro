import type { DbOrTx } from "@/lib/db";
import { addDaysUTC, isoDate, utcDay } from "@/lib/dates";
import { dec, toStr } from "@/lib/money";
import { getSettings } from "./settings";

function dayRange(days: number, now: Date) {
  const end = utcDay(now);
  return Array.from({ length: days }, (_, i) => isoDate(addDaysUTC(end, i - days + 1)));
}

/** Per-user chart series (all values are SIMULATED demo USDT, as strings). */
export async function getUserCharts(db: DbOrTx, userId: string, days = 30, now: Date = new Date()) {
  const range = dayRange(days, now);
  const start = range[0];

  const [eod, prior, rewards, flows] = await Promise.all([
    db.$queryRaw<{ day: string; total: string }[]>`
      SELECT DISTINCT ON (d) d::text AS day, ("balanceAfter" + "lockedAfter")::text AS total
      FROM (SELECT ("createdAt" AT TIME ZONE 'UTC')::date AS d, "balanceAfter", "lockedAfter", "seq"
            FROM "ledger_entries" WHERE "userId" = ${userId} AND "createdAt" >= ${start}::date) t
      ORDER BY d, "seq" DESC`,
    db.$queryRaw<{ total: string }[]>`
      SELECT ("balanceAfter" + "lockedAfter")::text AS total FROM "ledger_entries"
      WHERE "userId" = ${userId} AND "createdAt" < ${start}::date ORDER BY "seq" DESC LIMIT 1`,
    db.$queryRaw<{ day: string; amount: string; hashrate: string; contracts: number }[]>`
      SELECT "rewardDate"::text AS day, SUM("amount")::text AS amount, SUM("hashrateTh")::text AS hashrate, COUNT(*)::int AS contracts
      FROM "simulated_rewards" WHERE "userId" = ${userId} AND "rewardDate" >= ${start}::date
      GROUP BY "rewardDate"`,
    db.$queryRaw<{ day: string; type: string; amount: string }[]>`
      SELECT ("createdAt" AT TIME ZONE 'UTC')::date::text AS day, "type"::text AS type, SUM("amount")::text AS amount
      FROM "ledger_entries" WHERE "userId" = ${userId} AND "createdAt" >= ${start}::date
      GROUP BY 1, 2`,
  ]);

  const eodMap = new Map(eod.map((r) => [r.day, r.total]));
  let running = prior[0]?.total ?? "0";
  const balanceHistory = range.map((day) => {
    running = eodMap.get(day) ?? running;
    return { day, balance: toStr(running, 2) };
  });

  const rewardMap = new Map(rewards.map((r) => [r.day, r]));
  const dailyRewards = range.map((day) => ({ day, reward: toStr(rewardMap.get(day)?.amount ?? 0, 8) }));
  const miningActivity = range.map((day) => ({
    day,
    hashrate: dec(rewardMap.get(day)?.hashrate ?? 0).toFixed(2),
    contracts: rewardMap.get(day)?.contracts ?? 0,
  }));

  const flowMap = new Map<string, { deposits: string; withdrawals: string; plans: string; rewards: string }>();
  for (const day of range) flowMap.set(day, { deposits: "0", withdrawals: "0", plans: "0", rewards: "0" });
  for (const f of flows) {
    const row = flowMap.get(f.day);
    if (!row) continue;
    const a = dec(f.amount);
    if (f.type === "DEPOSIT" || f.type === "DEMO_CREDIT") row.deposits = dec(row.deposits).add(a).toFixed(2);
    if (f.type === "WITHDRAWAL_HOLD") row.withdrawals = dec(row.withdrawals).add(a.abs()).toFixed(2);
    if (f.type === "WITHDRAWAL_REFUND") row.withdrawals = dec(row.withdrawals).sub(a).toFixed(2);
    if (f.type === "PLAN_PURCHASE") row.plans = dec(row.plans).add(a.abs()).toFixed(2);
    if (f.type === "REWARD") row.rewards = dec(row.rewards).add(a).toFixed(2);
  }
  const transactions = range.map((day) => ({ day, ...flowMap.get(day)! }));

  return { balanceHistory, dailyRewards, miningActivity, transactions };
}

/** Platform-wide figures for the admin overview. */
export async function getAdminStats(db: DbOrTx, now: Date = new Date()) {
  const since30 = new Date(now.getTime() - 30 * 86_400_000);
  const [
    totalUsers, activeUsers, suspendedUsers, verifiedUsers,
    depositsAgg, pendingDeposits, withdrawalsAgg, pendingWithdrawals, rewardsAgg,
    activeContracts, hashrateAgg, walletAgg, lastRun, settings, openTickets,
  ] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { status: "ACTIVE", lastLoginAt: { gte: since30 } } }),
    db.user.count({ where: { status: "SUSPENDED" } }),
    db.user.count({ where: { emailVerifiedAt: { not: null } } }),
    db.demoDeposit.aggregate({ where: { status: "CONFIRMED" }, _sum: { amount: true }, _count: true }),
    db.demoDeposit.count({ where: { status: "PENDING" } }),
    db.demoWithdrawal.aggregate({ where: { status: "COMPLETED" }, _sum: { amount: true }, _count: true }),
    db.demoWithdrawal.count({ where: { status: { in: ["PENDING", "APPROVED"] } } }),
    db.simulatedReward.aggregate({ _sum: { amount: true }, _count: true }),
    db.userMiningPlan.count({ where: { status: "ACTIVE" } }),
    db.userMiningPlan.aggregate({ where: { status: "ACTIVE" }, _sum: { hashrateTh: true } }),
    db.virtualWallet.aggregate({ _sum: { availableBalance: true, lockedBalance: true } }),
    db.simulationRun.findFirst({ orderBy: { startedAt: "desc" } }),
    getSettings(db),
    db.supportTicket.count({ where: { status: "OPEN" } }),
  ]);

  const range = dayRange(30, now);
  const start = range[0];
  const [regs, rewardsByDay, depByDay, wdrByDay] = await Promise.all([
    db.$queryRaw<{ day: string; n: number }[]>`SELECT ("createdAt" AT TIME ZONE 'UTC')::date::text AS day, COUNT(*)::int AS n FROM "users" WHERE "createdAt" >= ${start}::date GROUP BY 1`,
    db.$queryRaw<{ day: string; amount: string }[]>`SELECT "rewardDate"::text AS day, SUM("amount")::text AS amount FROM "simulated_rewards" WHERE "rewardDate" >= ${start}::date GROUP BY 1`,
    db.$queryRaw<{ day: string; amount: string }[]>`SELECT ("createdAt" AT TIME ZONE 'UTC')::date::text AS day, SUM("amount")::text AS amount FROM "demo_deposits" WHERE "status" = 'CONFIRMED' AND "createdAt" >= ${start}::date GROUP BY 1`,
    db.$queryRaw<{ day: string; amount: string }[]>`SELECT ("createdAt" AT TIME ZONE 'UTC')::date::text AS day, SUM("amount")::text AS amount FROM "demo_withdrawals" WHERE "status" <> 'REJECTED' AND "createdAt" >= ${start}::date GROUP BY 1`,
  ]);
  const m = <T extends { day: string }>(rows: T[]) => new Map(rows.map((r) => [r.day, r]));
  const regM = m(regs), rwM = m(rewardsByDay), dM = m(depByDay), wM = m(wdrByDay);

  return {
    users: { total: totalUsers, active30d: activeUsers, suspended: suspendedUsers, verified: verifiedUsers },
    deposits: { confirmedSum: toStr(depositsAgg._sum.amount ?? 0, 2), confirmedCount: depositsAgg._count, pending: pendingDeposits },
    withdrawals: { completedSum: toStr(withdrawalsAgg._sum.amount ?? 0, 2), completedCount: withdrawalsAgg._count, pending: pendingWithdrawals },
    rewards: { sum: toStr(rewardsAgg._sum.amount ?? 0, 2), count: rewardsAgg._count },
    contracts: { active: activeContracts, hashrateTh: dec(hashrateAgg._sum.hashrateTh ?? 0).toFixed(2) },
    wallets: { available: toStr(walletAgg._sum.availableBalance ?? 0, 2), locked: toStr(walletAgg._sum.lockedBalance ?? 0, 2) },
    simulation: { paused: settings["simulation.paused"], multiplier: settings["simulation.rewardMultiplier"], lastRun },
    support: { open: openTickets },
    series: range.map((day) => ({
      day,
      registrations: regM.get(day)?.n ?? 0,
      rewards: toStr(rwM.get(day)?.amount ?? 0, 2),
      deposits: toStr(dM.get(day)?.amount ?? 0, 2),
      withdrawals: toStr(wM.get(day)?.amount ?? 0, 2),
    })),
  };
}

/** Public homepage statistics — real aggregate counts of the DEMO database, labelled as demo data. */
export async function getPublicDemoStats(db: DbOrTx) {
  const [users, contracts, hashrate, rewards] = await Promise.all([
    db.user.count(),
    db.userMiningPlan.count({ where: { status: "ACTIVE" } }),
    db.userMiningPlan.aggregate({ where: { status: "ACTIVE" }, _sum: { hashrateTh: true } }),
    db.simulatedReward.aggregate({ _sum: { amount: true } }),
  ]);
  return {
    users,
    activeContracts: contracts,
    hashrateTh: dec(hashrate._sum.hashrateTh ?? 0).toFixed(0),
    rewards: toStr(rewards._sum.amount ?? 0, 2),
  };
}
