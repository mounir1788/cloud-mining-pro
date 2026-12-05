import type { DbOrTx, Tx } from "@/lib/db";
import type { LedgerEntry } from "@/generated/prisma/client";
import type { LedgerEntryType } from "@/generated/prisma/enums";
import { AppError } from "@/lib/errors";
import { dec, toDb, type Money, MONEY_DP } from "@/lib/money";
import { generateTxId, type TxPrefix } from "@/lib/ids";

const PREFIX: Record<LedgerEntryType, TxPrefix> = {
  DEMO_CREDIT: "CRD",
  DEPOSIT: "DEP",
  WITHDRAWAL_HOLD: "WDR",
  WITHDRAWAL_REFUND: "REF",
  WITHDRAWAL_COMPLETE: "WDC",
  PLAN_PURCHASE: "PLN",
  REWARD: "RWD",
  ADMIN_ADJUSTMENT: "ADJ",
};

export type PostEntryInput = {
  userId: string;
  type: LedgerEntryType;
  /** Signed change of the AVAILABLE balance. */
  amount: Money | string;
  /** Signed change of the LOCKED balance (pending withdrawals). */
  lockedDelta?: Money | string;
  idempotencyKey: string;
  txId?: string;
  referenceType?: string;
  referenceId?: string;
  description?: string;
  createdById?: string | null;
  at?: Date;
};

type WalletRow = { id: string; availableBalance: string; lockedBalance: string };

/**
 * Locks the user's wallet row for the rest of the transaction.
 * Every balance-changing flow calls this first so that concurrent requests of
 * the same user are serialized (no double spending).
 */
export async function lockWallet(tx: Tx, userId: string): Promise<WalletRow> {
  const rows = await tx.$queryRaw<WalletRow[]>`
    SELECT "id", "availableBalance"::text AS "availableBalance", "lockedBalance"::text AS "lockedBalance"
    FROM "virtual_wallets" WHERE "userId" = ${userId} FOR UPDATE`;
  if (rows.length === 0) throw new AppError("WALLET_NOT_FOUND");
  return rows[0];
}

/**
 * The ONLY function allowed to change a wallet balance.
 * - must run inside an interactive transaction
 * - idempotent: the same idempotencyKey never produces two entries
 * - rejects any movement that would make a balance negative
 * - keeps wallet aggregates (deposited / withdrawn / rewards / spent) in sync
 */
export async function postLedgerEntry(tx: Tx, input: PostEntryInput): Promise<{ entry: LedgerEntry; created: boolean }> {
  const wallet = await lockWallet(tx, input.userId);

  // Checked after acquiring the lock: a concurrent duplicate has committed by now.
  const existing = await tx.ledgerEntry.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
  if (existing) return { entry: existing, created: false };

  const amount = dec(input.amount);
  const lockedDelta = dec(input.lockedDelta ?? 0);
  if (!amount.eq(amount.toDecimalPlaces(MONEY_DP)) || !lockedDelta.eq(lockedDelta.toDecimalPlaces(MONEY_DP))) {
    throw new AppError("INVALID_AMOUNT", "More than 8 decimal places");
  }

  const before = dec(wallet.availableBalance);
  const after = before.add(amount);
  const lockedAfter = dec(wallet.lockedBalance).add(lockedDelta);
  if (after.lt(0)) throw new AppError("INSUFFICIENT_BALANCE");
  if (lockedAfter.lt(0)) throw new AppError("LEDGER_INVARIANT", "Locked balance would become negative");

  const entry = await tx.ledgerEntry.create({
    data: {
      txId: input.txId ?? generateTxId(PREFIX[input.type], input.at ?? new Date()),
      walletId: wallet.id,
      userId: input.userId,
      type: input.type,
      amount: toDb(amount),
      lockedDelta: toDb(lockedDelta),
      balanceBefore: toDb(before),
      balanceAfter: toDb(after),
      lockedAfter: toDb(lockedAfter),
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      description: input.description,
      idempotencyKey: input.idempotencyKey,
      createdById: input.createdById ?? null,
    },
  });

  const totals: Record<string, { increment: string }> = {};
  if (input.type === "DEPOSIT") totals.totalDeposited = { increment: toDb(amount) };
  if (input.type === "REWARD") totals.totalRewards = { increment: toDb(amount) };
  if (input.type === "PLAN_PURCHASE") totals.totalSpentOnPlans = { increment: toDb(amount.neg()) };
  if (input.type === "WITHDRAWAL_COMPLETE") totals.totalWithdrawn = { increment: toDb(lockedDelta.neg()) };

  await tx.virtualWallet.update({
    where: { id: wallet.id },
    data: { availableBalance: toDb(after), lockedBalance: toDb(lockedAfter), ...totals },
  });

  return { entry, created: true };
}

export async function createWallet(tx: Tx, userId: string) {
  return tx.virtualWallet.create({ data: { userId } });
}

export async function getWallet(db: DbOrTx, userId: string) {
  const w = await db.virtualWallet.findUnique({ where: { userId } });
  if (!w) throw new AppError("WALLET_NOT_FOUND");
  return w;
}

export async function listLedger(
  db: DbOrTx,
  userId: string,
  opts: { page?: number; pageSize?: number; type?: LedgerEntryType } = {},
) {
  const pageSize = Math.min(opts.pageSize ?? 20, 100);
  const page = Math.max(1, opts.page ?? 1);
  const where = { userId, ...(opts.type ? { type: opts.type } : {}) };
  const [items, total] = await Promise.all([
    db.ledgerEntry.findMany({ where, orderBy: { seq: "desc" }, take: pageSize, skip: (page - 1) * pageSize }),
    db.ledgerEntry.count({ where }),
  ]);
  return { items, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) };
}

export type LedgerIssue = { userId: string; problem: string };

/**
 * Full consistency audit:
 *   available = Σ amount, locked = Σ lockedDelta, and every entry chains
 *   from the previous one (balanceBefore = previous balanceAfter).
 */
export async function verifyLedgerConsistency(db: DbOrTx, userId?: string): Promise<LedgerIssue[]> {
  const issues: LedgerIssue[] = [];
  const sums = await db.$queryRaw<{ userId: string; available: string; locked: string; sumAmount: string | null; sumLocked: string | null }[]>`
    SELECT w."userId", w."availableBalance"::text AS available, w."lockedBalance"::text AS locked,
           COALESCE(SUM(l."amount"), 0)::text AS "sumAmount", COALESCE(SUM(l."lockedDelta"), 0)::text AS "sumLocked"
    FROM "virtual_wallets" w LEFT JOIN "ledger_entries" l ON l."walletId" = w."id"
    WHERE (${userId ?? null}::text IS NULL OR w."userId" = ${userId ?? null}::text)
    GROUP BY w."userId", w."availableBalance", w."lockedBalance"`;
  for (const s of sums) {
    if (!dec(s.available).eq(dec(s.sumAmount ?? 0))) issues.push({ userId: s.userId, problem: `available ${s.available} != ledger sum ${s.sumAmount}` });
    if (!dec(s.locked).eq(dec(s.sumLocked ?? 0))) issues.push({ userId: s.userId, problem: `locked ${s.locked} != ledger locked sum ${s.sumLocked}` });
  }
  const chainBreaks = await db.$queryRaw<{ userId: string; txId: string }[]>`
    SELECT "userId", "txId" FROM (
      SELECT "userId", "txId", "balanceBefore",
             LAG("balanceAfter") OVER (PARTITION BY "walletId" ORDER BY "seq") AS prev
      FROM "ledger_entries"
      WHERE (${userId ?? null}::text IS NULL OR "userId" = ${userId ?? null}::text)
    ) t WHERE prev IS NOT NULL AND prev <> "balanceBefore"`;
  for (const c of chainBreaks) issues.push({ userId: c.userId, problem: `chain break at ${c.txId}` });
  return issues;
}
