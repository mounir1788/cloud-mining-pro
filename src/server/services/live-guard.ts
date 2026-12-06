import type { DbOrTx } from "@/lib/db";

/**
 * Live mode must never run on a database that contains simulation data: demo starter credits,
 * demo deposits/withdrawals or formula-based rewards would otherwise be shown as real money.
 * Returns the list of problems (empty = safe).
 */
export async function liveDatabaseProblems(db: DbOrTx): Promise<string[]> {
  const problems: string[] = [];
  const credits = await db.ledgerEntry.count({ where: { type: "DEMO_CREDIT" } });
  if (credits) problems.push(`${credits} demo starter credit(s) in the ledger`);
  const deposits = await db.demoDeposit.count({ where: { method: { in: ["DEMO_CARD", "DEMO_BANK_TRANSFER", "DEMO_VOUCHER"] } } });
  if (deposits) problems.push(`${deposits} demo deposit(s)`);
  const withdrawals = await db.demoWithdrawal.count({ where: { method: { in: ["DEMO_BANK_ACCOUNT", "DEMO_INTERNAL_WALLET"] } } });
  if (withdrawals) problems.push(`${withdrawals} demo withdrawal(s)`);
  // A live reward is always paid for a recorded pool_earnings day, with multiplier 1 and the
  // contract's own fixed rate per TH/s.
  const [orphan] = await db.$queryRaw<{ n: bigint }[]>`
    SELECT COUNT(*)::bigint AS n FROM "simulated_rewards" r
    JOIN "user_mining_plans" c ON c."id" = r."userMiningPlanId"
    LEFT JOIN "pool_earnings" e ON e."day" = r."rewardDate"
    WHERE e."id" IS NULL OR r."multiplier" <> 1 OR r."ratePerTh" <> c."dailyRewardPerTh"`;
  if (Number(orphan.n) > 0) problems.push(`${orphan.n} reward(s) not backed by recorded pool earnings`);
  return problems;
}

export function liveGuardMessage(problems: string[]): string {
  return `PLATFORM_MODE=live refused: the database contains simulation data (${problems.join("; ")}). ` +
    "Use a fresh database for live mode (see docs/LIVE_MODE.md); simulation balances must never be presented as real funds.";
}
