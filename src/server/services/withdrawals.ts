import type { Db, DbOrTx, Tx } from "@/lib/db";
import { isUniqueViolation } from "@/lib/db";
import type { DemoWithdrawalMethod, WithdrawalStatus } from "@/generated/prisma/enums";
import { AppError } from "@/lib/errors";
import { dec, parseAmountInput, toDb } from "@/lib/money";
import { generateTxId } from "@/lib/ids";
import { lockWallet, postLedgerEntry } from "./ledger";
import { getSettings } from "./settings";
import { writeAudit, type Actor } from "./audit";
import { notify } from "./notifications";

export const DEMO_WITHDRAWAL_METHODS: DemoWithdrawalMethod[] = ["DEMO_BANK_ACCOUNT", "DEMO_INTERNAL_WALLET"];

export type CreateWithdrawalInput = { amount: string; method: string; destinationLabel?: string; idempotencyKey: string };

/**
 * Creates a SIMULATED withdrawal request. The demo amount moves from the
 * available balance to the locked balance until an admin completes or rejects it.
 * Nothing is ever sent to a real wallet or bank.
 */
export async function createDemoWithdrawal(db: Db, actor: Actor & { id: string }, input: CreateWithdrawalInput) {
  const amount = parseAmountInput(input.amount);
  if (!amount) throw new AppError("INVALID_AMOUNT");
  if (!DEMO_WITHDRAWAL_METHODS.includes(input.method as DemoWithdrawalMethod)) throw new AppError("INVALID_METHOD");
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(input.idempotencyKey)) throw new AppError("INVALID_REQUEST");
  const label = input.destinationLabel?.trim().slice(0, 60) || null;

  const settings = await getSettings(db);
  if (amount.lt(dec(settings["withdrawals.minAmount"]))) throw new AppError("AMOUNT_BELOW_MIN", undefined, { min: settings["withdrawals.minAmount"] });
  if (amount.gt(dec(settings["withdrawals.maxAmount"]))) throw new AppError("AMOUNT_ABOVE_MAX", undefined, { max: settings["withdrawals.maxAmount"] });

  try {
    return await db.$transaction(async (tx) => {
      const wallet = await lockWallet(tx, actor.id);
      const existing = await tx.demoWithdrawal.findUnique({
        where: { userId_idempotencyKey: { userId: actor.id, idempotencyKey: input.idempotencyKey } },
      });
      if (existing) return { withdrawal: existing, duplicate: true };
      if (dec(wallet.availableBalance).lt(amount)) throw new AppError("INSUFFICIENT_BALANCE");

      const txId = generateTxId("WDR");
      const withdrawal = await tx.demoWithdrawal.create({
        data: {
          txId,
          userId: actor.id,
          amount: toDb(amount),
          method: input.method as DemoWithdrawalMethod,
          destinationLabel: label,
          idempotencyKey: input.idempotencyKey,
        },
      });
      await postLedgerEntry(tx, {
        userId: actor.id,
        type: "WITHDRAWAL_HOLD",
        amount: amount.neg(),
        lockedDelta: amount,
        txId,
        idempotencyKey: `withdrawal:${withdrawal.id}:hold`,
        referenceType: "demo_withdrawal",
        referenceId: withdrawal.id,
        description: "Simulated withdrawal request (amount on hold)",
      });
      await notify(tx, actor.id, "notif.withdrawalPending", { amount: toDb(amount), txId });
      await writeAudit(tx, actor, { action: "withdrawal.create", entityType: "demo_withdrawal", entityId: withdrawal.id, after: { amount: toDb(amount), txId } });
      return { withdrawal, duplicate: false };
    });
  } catch (e) {
    if (isUniqueViolation(e)) {
      const withdrawal = await db.demoWithdrawal.findUnique({
        where: { userId_idempotencyKey: { userId: actor.id, idempotencyKey: input.idempotencyKey } },
      });
      if (withdrawal) return { withdrawal, duplicate: true };
    }
    throw e;
  }
}

type WRow = { id: string; userId: string; status: WithdrawalStatus; amount: string; txId: string };

async function lockWithdrawal(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<WRow[]>`
    SELECT "id", "userId", "status"::text AS "status", "amount"::text AS "amount", "txId"
    FROM "demo_withdrawals" WHERE "id" = ${id} FOR UPDATE`;
  if (!rows[0]) throw new AppError("NOT_FOUND");
  return rows[0];
}

/** PENDING → APPROVED (no balance change). */
export async function approveWithdrawal(db: Db, admin: Actor & { id: string }, id: string, note?: string) {
  return db.$transaction(async (tx) => {
    const w = await lockWithdrawal(tx, id);
    if (w.status !== "PENDING") throw new AppError("INVALID_STATUS");
    const updated = await tx.demoWithdrawal.update({
      where: { id },
      data: { status: "APPROVED", reviewedById: admin.id, reviewedAt: new Date(), reviewNote: note?.slice(0, 500) },
    });
    await notify(tx, w.userId, "notif.withdrawalApproved", { amount: w.amount, txId: w.txId });
    await writeAudit(tx, admin, { action: "withdrawal.approve", entityType: "demo_withdrawal", entityId: id, before: { status: w.status }, after: { status: "APPROVED", note } });
    return updated;
  });
}

/** PENDING|APPROVED → REJECTED: the held demo amount returns to the available balance. */
export async function rejectWithdrawal(db: Db, admin: Actor & { id: string }, id: string, note?: string) {
  return db.$transaction(async (tx) => {
    const w = await lockWithdrawal(tx, id);
    if (w.status !== "PENDING" && w.status !== "APPROVED") throw new AppError("INVALID_STATUS");
    await postLedgerEntry(tx, {
      userId: w.userId,
      type: "WITHDRAWAL_REFUND",
      amount: w.amount,
      lockedDelta: dec(w.amount).neg(),
      idempotencyKey: `withdrawal:${id}:refund`,
      referenceType: "demo_withdrawal",
      referenceId: id,
      description: "Simulated withdrawal rejected — amount released",
      createdById: admin.id,
    });
    const updated = await tx.demoWithdrawal.update({
      where: { id },
      data: { status: "REJECTED", reviewedById: admin.id, reviewedAt: new Date(), reviewNote: note?.slice(0, 500) },
    });
    await notify(tx, w.userId, "notif.withdrawalRejected", { amount: w.amount, txId: w.txId });
    await writeAudit(tx, admin, { action: "withdrawal.reject", entityType: "demo_withdrawal", entityId: id, before: { status: w.status }, after: { status: "REJECTED", note } });
    return updated;
  });
}

/** APPROVED → COMPLETED (simulation only): the held demo amount leaves the wallet. */
export async function completeWithdrawal(db: Db, admin: Actor & { id: string }, id: string, note?: string) {
  return db.$transaction(async (tx) => {
    const w = await lockWithdrawal(tx, id);
    if (w.status !== "APPROVED") throw new AppError("INVALID_STATUS");
    await postLedgerEntry(tx, {
      userId: w.userId,
      type: "WITHDRAWAL_COMPLETE",
      amount: "0",
      lockedDelta: dec(w.amount).neg(),
      idempotencyKey: `withdrawal:${id}:complete`,
      referenceType: "demo_withdrawal",
      referenceId: id,
      description: "Simulated withdrawal completed (no real transfer)",
      createdById: admin.id,
    });
    const updated = await tx.demoWithdrawal.update({
      where: { id },
      data: { status: "COMPLETED", completedAt: new Date(), reviewedById: admin.id, reviewNote: note?.slice(0, 500) ?? undefined },
    });
    await notify(tx, w.userId, "notif.withdrawalCompleted", { amount: w.amount, txId: w.txId });
    await writeAudit(tx, admin, { action: "withdrawal.complete", entityType: "demo_withdrawal", entityId: id, before: { status: w.status }, after: { status: "COMPLETED", note } });
    return updated;
  });
}

export async function listUserWithdrawals(db: DbOrTx, userId: string, take = 50) {
  return db.demoWithdrawal.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take });
}

export async function listWithdrawals(db: DbOrTx, opts: { status?: WithdrawalStatus; page?: number; pageSize?: number } = {}) {
  const pageSize = Math.min(opts.pageSize ?? 25, 100);
  const page = Math.max(1, opts.page ?? 1);
  const where = opts.status ? { status: opts.status } : {};
  const [items, total] = await Promise.all([
    db.demoWithdrawal.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: pageSize,
      skip: (page - 1) * pageSize,
      include: { user: { select: { email: true } }, reviewedBy: { select: { email: true } } },
    }),
    db.demoWithdrawal.count({ where }),
  ]);
  return { items, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) };
}
