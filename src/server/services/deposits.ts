import type { Db, DbOrTx, Tx } from "@/lib/db";
import { isUniqueViolation } from "@/lib/db";
import type { DemoPaymentMethod, DepositStatus } from "@/generated/prisma/enums";
import { AppError } from "@/lib/errors";
import { dec, parseAmountInput, toDb } from "@/lib/money";
import { generateTxId } from "@/lib/ids";
import { utcDay } from "@/lib/dates";
import { lockWallet, postLedgerEntry } from "./ledger";
import { getSettings } from "./settings";
import { writeAudit, type Actor } from "./audit";
import { notify } from "./notifications";

export const DEMO_PAYMENT_METHODS: DemoPaymentMethod[] = ["DEMO_CARD", "DEMO_BANK_TRANSFER", "DEMO_VOUCHER"];

export type CreateDepositInput = { amount: string; method: string; idempotencyKey: string };

/**
 * Creates a SIMULATED deposit. No money moves anywhere: depending on the
 * `deposits.autoConfirm` setting the demo amount is credited immediately or
 * waits for an administrator's review.
 */
export async function createDemoDeposit(db: Db, actor: Actor & { id: string }, input: CreateDepositInput) {
  const amount = parseAmountInput(input.amount);
  if (!amount) throw new AppError("INVALID_AMOUNT");
  if (!DEMO_PAYMENT_METHODS.includes(input.method as DemoPaymentMethod)) throw new AppError("INVALID_METHOD");
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(input.idempotencyKey)) throw new AppError("INVALID_REQUEST");

  const settings = await getSettings(db);
  if (amount.lt(dec(settings["deposits.minAmount"]))) throw new AppError("AMOUNT_BELOW_MIN", undefined, { min: settings["deposits.minAmount"] });
  if (amount.gt(dec(settings["deposits.maxAmount"]))) throw new AppError("AMOUNT_ABOVE_MAX", undefined, { max: settings["deposits.maxAmount"] });

  try {
    return await db.$transaction(async (tx) => {
      await lockWallet(tx, actor.id); // serializes this user's money operations

      const existing = await tx.demoDeposit.findUnique({
        where: { userId_idempotencyKey: { userId: actor.id, idempotencyKey: input.idempotencyKey } },
      });
      if (existing) return { deposit: existing, duplicate: true };

      const today = await tx.demoDeposit.aggregate({
        where: { userId: actor.id, status: { in: ["PENDING", "CONFIRMED"] }, createdAt: { gte: utcDay() } },
        _sum: { amount: true },
      });
      if (dec(today._sum.amount ?? 0).add(amount).gt(dec(settings["deposits.dailyLimit"]))) {
        throw new AppError("DAILY_LIMIT_EXCEEDED", undefined, { limit: settings["deposits.dailyLimit"] });
      }

      const txId = generateTxId("DEP");
      let deposit = await tx.demoDeposit.create({
        data: { txId, userId: actor.id, amount: toDb(amount), method: input.method as DemoPaymentMethod, idempotencyKey: input.idempotencyKey },
      });

      if (settings["deposits.autoConfirm"]) {
        const { entry } = await postLedgerEntry(tx, {
          userId: actor.id,
          type: "DEPOSIT",
          amount,
          txId,
          idempotencyKey: `deposit:${deposit.id}`,
          referenceType: "demo_deposit",
          referenceId: deposit.id,
          description: "Simulated deposit (auto-confirmed)",
        });
        deposit = await tx.demoDeposit.update({
          where: { id: deposit.id },
          data: { status: "CONFIRMED", ledgerEntryId: entry.id, reviewedAt: new Date(), reviewNote: "auto-confirmed (simulation)" },
        });
        await notify(tx, actor.id, "notif.depositConfirmed", { amount: toDb(amount), txId });
      } else {
        await notify(tx, actor.id, "notif.depositPending", { amount: toDb(amount), txId });
      }

      await writeAudit(tx, actor, { action: "deposit.create", entityType: "demo_deposit", entityId: deposit.id, after: { amount: toDb(amount), status: deposit.status, txId } });
      return { deposit, duplicate: false };
    });
  } catch (e) {
    if (isUniqueViolation(e)) {
      const deposit = await db.demoDeposit.findUnique({
        where: { userId_idempotencyKey: { userId: actor.id, idempotencyKey: input.idempotencyKey } },
      });
      if (deposit) return { deposit, duplicate: true };
    }
    throw e;
  }
}

type DepositRow = { id: string; userId: string; status: DepositStatus; amount: string; txId: string };

async function lockDeposit(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<DepositRow[]>`
    SELECT "id", "userId", "status"::text AS "status", "amount"::text AS "amount", "txId"
    FROM "demo_deposits" WHERE "id" = ${id} FOR UPDATE`;
  if (!rows[0]) throw new AppError("NOT_FOUND");
  return rows[0];
}

/** Admin: confirm a pending demo deposit (credits the simulated balance). */
export async function confirmDeposit(db: Db, admin: Actor & { id: string }, depositId: string, note?: string) {
  return db.$transaction(async (tx) => {
    const d = await lockDeposit(tx, depositId);
    if (d.status !== "PENDING") throw new AppError("INVALID_STATUS");
    const { entry } = await postLedgerEntry(tx, {
      userId: d.userId,
      type: "DEPOSIT",
      amount: d.amount,
      txId: d.txId,
      idempotencyKey: `deposit:${d.id}`,
      referenceType: "demo_deposit",
      referenceId: d.id,
      description: "Simulated deposit (confirmed by admin)",
      createdById: admin.id,
    });
    const updated = await tx.demoDeposit.update({
      where: { id: d.id },
      data: { status: "CONFIRMED", ledgerEntryId: entry.id, reviewedById: admin.id, reviewedAt: new Date(), reviewNote: note?.slice(0, 500) },
    });
    await notify(tx, d.userId, "notif.depositConfirmed", { amount: d.amount, txId: d.txId });
    await writeAudit(tx, admin, { action: "deposit.confirm", entityType: "demo_deposit", entityId: d.id, before: { status: d.status }, after: { status: "CONFIRMED", note } });
    return updated;
  });
}

/** Admin: reject a pending demo deposit (no balance change). */
export async function rejectDeposit(db: Db, admin: Actor & { id: string }, depositId: string, note?: string) {
  return db.$transaction(async (tx) => {
    const d = await lockDeposit(tx, depositId);
    if (d.status !== "PENDING") throw new AppError("INVALID_STATUS");
    const updated = await tx.demoDeposit.update({
      where: { id: d.id },
      data: { status: "REJECTED", reviewedById: admin.id, reviewedAt: new Date(), reviewNote: note?.slice(0, 500) },
    });
    await notify(tx, d.userId, "notif.depositRejected", { amount: d.amount, txId: d.txId });
    await writeAudit(tx, admin, { action: "deposit.reject", entityType: "demo_deposit", entityId: d.id, before: { status: d.status }, after: { status: "REJECTED", note } });
    return updated;
  });
}

export async function listUserDeposits(db: DbOrTx, userId: string, take = 50) {
  return db.demoDeposit.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take });
}

export async function listDeposits(db: DbOrTx, opts: { status?: DepositStatus; page?: number; pageSize?: number } = {}) {
  const pageSize = Math.min(opts.pageSize ?? 25, 100);
  const page = Math.max(1, opts.page ?? 1);
  const where = opts.status ? { status: opts.status } : {};
  const [items, total] = await Promise.all([
    db.demoDeposit.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: pageSize,
      skip: (page - 1) * pageSize,
      include: { user: { select: { email: true } }, reviewedBy: { select: { email: true } } },
    }),
    db.demoDeposit.count({ where }),
  ]);
  return { items, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) };
}
