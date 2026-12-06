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
import { isLiveMode } from "@/lib/mode";
import { RIP_RE, FIAT, usdToDzd } from "./baridimob";
import { binanceConfig, type BinanceMatchConfig } from "./direct-deposits";
import { BINANCE_WITHDRAW_COMPLETED, fetchUsdtWithdrawals } from "@/server/integrations/binance";

export const DEMO_WITHDRAWAL_METHODS: DemoWithdrawalMethod[] = ["DEMO_BANK_ACCOUNT", "DEMO_INTERNAL_WALLET"];

/**
 * Live mode payout network (the wallet is denominated in USDT): USDT on BNB Smart Chain (BEP20), the
 * network the operator pays from with Binance. The address is typed by the customer — the platform never
 * generates addresses — and only its format is checked here.
 */
export const PAYOUT_NETWORKS = {
  USDT_BEP20: /^0x[0-9a-fA-F]{40}$/,
} as const;
/** Live mode withdrawal methods: USDT (BEP20) to the customer's address, or DZD to his BaridiMob account. */
export const LIVE_WITHDRAWAL_METHODS = ["CRYPTO_ADDRESS", "BARIDIMOB"] as const;
export type PayoutNetwork = keyof typeof PAYOUT_NETWORKS;
export const PAYOUT_NETWORK_KEYS = Object.keys(PAYOUT_NETWORKS) as PayoutNetwork[];

export type CreateWithdrawalInput = { amount: string; method: string; destinationLabel?: string; idempotencyKey: string; network?: string; address?: string; name?: string };

/**
 * Creates a SIMULATED withdrawal request. The demo amount moves from the
 * available balance to the locked balance until an admin completes or rejects it.
 * Nothing is ever sent to a real wallet or bank.
 */
export async function createDemoWithdrawal(db: Db, actor: Actor & { id: string }, input: CreateWithdrawalInput) {
  const amount = parseAmountInput(input.amount);
  if (!amount) throw new AppError("INVALID_AMOUNT");
  const live = isLiveMode();
  let payoutNetwork: string | null = null;
  let payoutAddress: string | null = null;
  let payoutName: string | null = null;
  const settings = await getSettings(db);
  if (live) {
    if (input.method === "CRYPTO_ADDRESS") {
      if (!PAYOUT_NETWORK_KEYS.includes(input.network as PayoutNetwork)) throw new AppError("INVALID_NETWORK");
      payoutNetwork = input.network as PayoutNetwork;
      payoutAddress = (input.address ?? "").trim();
      if (!PAYOUT_NETWORKS[payoutNetwork as PayoutNetwork].test(payoutAddress)) throw new AppError("INVALID_ADDRESS");
    } else if (input.method === "BARIDIMOB") {
      if (!settings["baridimob.withdrawalsEnabled"]) throw new AppError("INVALID_METHOD");
      payoutNetwork = "BARIDIMOB";
      payoutAddress = (input.address ?? "").replace(/[\s-]/g, "");
      if (!RIP_RE.test(payoutAddress)) throw new AppError("INVALID_RIP");
      payoutName = (input.name ?? "").trim().replace(/\s+/g, " ");
      if (payoutName.length < 3 || payoutName.length > 80) throw new AppError("NAME_REQUIRED");
    } else throw new AppError("INVALID_METHOD");
  } else if (!DEMO_WITHDRAWAL_METHODS.includes(input.method as DemoWithdrawalMethod)) throw new AppError("INVALID_METHOD");
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(input.idempotencyKey)) throw new AppError("INVALID_REQUEST");
  const label = input.destinationLabel?.trim().slice(0, 60) || null;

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
          payoutNetwork,
          payoutAddress,
          payoutName,
          // BaridiMob: the DZD amount to pay is fixed now, at the current rate.
          ...(input.method === "BARIDIMOB" && live
            ? { fiatAmount: usdToDzd(amount, settings["baridimob.dzdPerUsd"]).toFixed(2), fiatCurrency: FIAT, exchangeRate: dec(settings["baridimob.dzdPerUsd"]).toFixed(8) }
            : {}),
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
        description: live ? `Withdrawal request to ${payoutNetwork} (amount on hold)` : "Simulated withdrawal request (amount on hold)",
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
      description: isLiveMode() ? "Withdrawal rejected — amount released" : "Simulated withdrawal rejected — amount released",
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

export type PayoutDeps = { binance?: BinanceMatchConfig | null; fetchImpl?: typeof fetch; now?: Date };

type PayoutRow = { amount: string; payoutNetwork: string | null; payoutAddress: string | null; createdAt: Date };

/**
 * Binance configured: the reference the operator enters (Binance withdrawal ID or blockchain hash) must be
 * a COMPLETED USDT withdrawal of his account, on the configured network, to the customer's address, for at
 * least the requested amount (the network fee may be deducted). Returns the reference to store.
 */
async function verifyBinancePayout(w: PayoutRow, ref: string, bn: BinanceMatchConfig, deps: PayoutDeps): Promise<string> {
  const now = (deps.now ?? new Date()).getTime();
  const startTime = Math.max(w.createdAt.getTime() - 3600_000, now - 89 * 24 * 3600_000 + 60_000);
  const rows = await fetchUsdtWithdrawals(bn, { startTime, endTime: now }, deps.fetchImpl, now);
  const r = rows.find((x) => x.id === ref || (x.txId && x.txId.trim().toLowerCase() === ref.toLowerCase()));
  if (!r) throw new AppError("PAYOUT_NOT_FOUND");
  if (r.coin !== "USDT" || (r.network && r.network !== bn.network) || r.address.toLowerCase() !== (w.payoutAddress ?? "").toLowerCase()) {
    throw new AppError("PAYOUT_MISMATCH", undefined, { address: r.address, network: r.network || "?" });
  }
  if (r.status !== BINANCE_WITHDRAW_COMPLETED) throw new AppError("PAYOUT_NOT_COMPLETED", undefined, { status: r.status });
  if (dec(r.amount).add(dec(r.transactionFee)).lt(dec(w.amount))) {
    throw new AppError("PAYOUT_AMOUNT_LOW", undefined, { sent: r.amount, expected: dec(w.amount).toString() });
  }
  const hash = /^0x[0-9a-f]{64}$/.test(r.txId.trim().toLowerCase()) ? r.txId.trim().toLowerCase() : null;
  return hash ?? `binance:${r.txId.trim() || r.id}`;
}

/**
 * APPROVED → COMPLETED: the held amount leaves the wallet.
 * Live mode: the operator has already sent the funds from his own Binance account / wallet / BaridiMob and
 * MUST record the real transfer reference. A USDT payout is checked against his Binance withdraw history
 * when a read-only Binance key is configured. One reference completes one withdrawal (unique column).
 */
export async function completeWithdrawal(db: Db, admin: Actor & { id: string }, id: string, note?: string, reference?: string, deps: PayoutDeps = {}) {
  const live = isLiveMode();
  let ref = (reference ?? "").trim().replace(/\s+/g, " ");
  if (live && !/^[A-Za-z0-9][A-Za-z0-9:_\-/. #]{3,199}$/.test(ref)) throw new AppError("REFERENCE_REQUIRED");
  if (/^0x[0-9a-fA-F]{64}$/.test(ref)) ref = ref.toLowerCase();
  if (live) {
    const w = await db.demoWithdrawal.findUnique({ where: { id }, select: { amount: true, payoutNetwork: true, payoutAddress: true, createdAt: true, status: true, method: true } });
    if (!w) throw new AppError("NOT_FOUND");
    if (w.status !== "APPROVED") throw new AppError("INVALID_STATUS");
    const bn = deps.binance === undefined ? binanceConfig() : deps.binance;
    if (bn && w.method === "CRYPTO_ADDRESS" && w.payoutNetwork === "USDT_BEP20") {
      ref = await verifyBinancePayout({ ...w, amount: w.amount.toString() }, ref, bn, deps);
    }
  }
  try {
    return await db.$transaction(async (tx) => {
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
        description: live ? `Withdrawal paid — reference ${ref}` : "Simulated withdrawal completed (no real transfer)",
        createdById: admin.id,
      });
      const updated = await tx.demoWithdrawal.update({
        where: { id },
        data: { status: "COMPLETED", completedAt: new Date(), reviewedById: admin.id, reviewNote: note?.slice(0, 500) ?? undefined, payoutReference: live ? ref : undefined },
      });
      await notify(tx, w.userId, "notif.withdrawalCompleted", { amount: w.amount, txId: w.txId });
      await writeAudit(tx, admin, { action: "withdrawal.complete", entityType: "demo_withdrawal", entityId: id, before: { status: w.status }, after: { status: "COMPLETED", note, reference: live ? ref : undefined } });
      return updated;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError("PAYOUT_REFERENCE_USED");
    throw e;
  }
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
