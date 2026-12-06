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
import { logSystem } from "./audit";
import { isLiveMode } from "@/lib/mode";
import { env, gatewayConfigured } from "@/lib/env";
import { classifyStatus, createInvoice, type IpnPayload, type NowPaymentsConfig } from "@/server/integrations/nowpayments";

export const DEMO_PAYMENT_METHODS: DemoPaymentMethod[] = ["DEMO_CARD", "DEMO_BANK_TRANSFER", "DEMO_VOUCHER"];

export type CreateDepositInput = { amount: string; method: string; idempotencyKey: string };

/**
 * Creates a SIMULATED deposit. No money moves anywhere: depending on the
 * `deposits.autoConfirm` setting the demo amount is credited immediately or
 * waits for an administrator's review.
 */
export async function createDemoDeposit(db: Db, actor: Actor & { id: string }, input: CreateDepositInput) {
  if (isLiveMode()) throw new AppError("INVALID_METHOD"); // live mode: only the payment gateway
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
    // A direct transfer whose amount is not known yet cannot be confirmed: reject it and adjust the balance instead.
    if (dec(d.amount).lte(0)) throw new AppError("INVALID_AMOUNT");
    const { entry } = await postLedgerEntry(tx, {
      userId: d.userId,
      type: "DEPOSIT",
      amount: d.amount,
      txId: d.txId,
      idempotencyKey: `deposit:${d.id}`,
      referenceType: "demo_deposit",
      referenceId: d.id,
      description: isLiveMode() ? "Deposit confirmed by an administrator" : "Simulated deposit (confirmed by admin)",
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

// ─────────────────────────────── Live mode: payment gateway ───────────────────────────────

export function gatewayConfig(): NowPaymentsConfig | null {
  if (!gatewayConfigured()) return null;
  const e = env();
  return { apiKey: e.NOWPAYMENTS_API_KEY!, ipnSecret: e.NOWPAYMENTS_IPN_SECRET!, apiUrl: e.NOWPAYMENTS_API_URL, priceCurrency: e.NOWPAYMENTS_PRICE_CURRENCY, payCurrency: e.NOWPAYMENTS_PAY_CURRENCY };
}

type GatewayDeps = { config?: NowPaymentsConfig | null; fetchImpl?: typeof fetch; appUrl?: string };

/**
 * Live mode: records a PENDING deposit, then asks the gateway for an invoice whose
 * order_id is the deposit id. The customer pays on the gateway's page; the balance is
 * credited ONLY when the gateway's signed notification reports the payment as finished.
 */
export async function createGatewayDeposit(db: Db, actor: Actor & { id: string }, input: { amount: string; idempotencyKey: string }, deps: GatewayDeps = {}) {
  if (!isLiveMode()) throw new AppError("INVALID_METHOD");
  const cfg = deps.config === undefined ? gatewayConfig() : deps.config;
  if (!cfg) throw new AppError("GATEWAY_NOT_CONFIGURED");
  const amount = parseAmountInput(input.amount);
  if (!amount) throw new AppError("INVALID_AMOUNT");
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(input.idempotencyKey)) throw new AppError("INVALID_REQUEST");
  const settings = await getSettings(db);
  if (amount.lt(dec(settings["deposits.minAmount"]))) throw new AppError("AMOUNT_BELOW_MIN", undefined, { min: settings["deposits.minAmount"] });
  if (amount.gt(dec(settings["deposits.maxAmount"]))) throw new AppError("AMOUNT_ABOVE_MAX", undefined, { max: settings["deposits.maxAmount"] });

  let deposit;
  try {
    deposit = await db.$transaction(async (tx) => {
      await lockWallet(tx, actor.id);
      const existing = await tx.demoDeposit.findUnique({ where: { userId_idempotencyKey: { userId: actor.id, idempotencyKey: input.idempotencyKey } } });
      if (existing) return existing;
      const today = await tx.demoDeposit.aggregate({
        where: { userId: actor.id, status: { in: ["PENDING", "CONFIRMED"] }, createdAt: { gte: utcDay() } },
        _sum: { amount: true },
      });
      if (dec(today._sum.amount ?? 0).add(amount).gt(dec(settings["deposits.dailyLimit"]))) {
        throw new AppError("DAILY_LIMIT_EXCEEDED", undefined, { limit: settings["deposits.dailyLimit"] });
      }
      const created = await tx.demoDeposit.create({
        data: { txId: generateTxId("DEP"), userId: actor.id, amount: toDb(amount), method: "CRYPTO_GATEWAY", provider: "nowpayments", idempotencyKey: input.idempotencyKey },
      });
      await writeAudit(tx, actor, { action: "deposit.create", entityType: "demo_deposit", entityId: created.id, after: { amount: toDb(amount), provider: "nowpayments", txId: created.txId } });
      return created;
    });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    deposit = await db.demoDeposit.findUniqueOrThrow({ where: { userId_idempotencyKey: { userId: actor.id, idempotencyKey: input.idempotencyKey } } });
  }
  if (deposit.paymentUrl || deposit.status !== "PENDING") return deposit;

  const appUrl = (deps.appUrl ?? env().APP_URL).replace(/\/$/, "");
  try {
    const invoice = await createInvoice(cfg, {
      amount: toDb(amount).replace(/0+$/, "").replace(/\.$/, ""),
      orderId: deposit.id,
      description: `Deposit ${deposit.txId}`,
      callbackUrl: `${appUrl}/api/payments/nowpayments`,
      successUrl: `${appUrl}/dashboard/deposit?paid=${deposit.txId}`,
      cancelUrl: `${appUrl}/dashboard/deposit`,
    }, deps.fetchImpl);
    return await db.demoDeposit.update({ where: { id: deposit.id }, data: { providerInvoiceId: invoice.id, paymentUrl: invoice.url, providerStatus: "invoice_created" } });
  } catch (e) {
    await db.demoDeposit.updateMany({ where: { id: deposit.id, status: "PENDING" }, data: { status: "REJECTED", reviewNote: "gateway error: invoice not created", reviewedAt: new Date() } });
    await logSystem(db, "ERROR", "payments", `Invoice creation failed for ${deposit.txId}`, { error: e instanceof Error ? e.message : String(e) });
    throw e instanceof AppError ? e : new AppError("GATEWAY_UNAVAILABLE");
  }
}

export type IpnOutcome = "credited" | "already-processed" | "rejected" | "review" | "updated" | "mismatch" | "unknown-order";

/**
 * Applies a VERIFIED gateway notification (the caller checks the signature first).
 * Idempotent: the deposit row is locked and the ledger key `deposit:<id>` is unique,
 * so repeated or concurrent notifications credit at most once.
 */
export async function applyGatewayNotification(db: Db, payload: IpnPayload, cfg: Pick<NowPaymentsConfig, "priceCurrency">): Promise<IpnOutcome> {
  const orderId = typeof payload.order_id === "string" ? payload.order_id : "";
  const found = orderId ? await db.demoDeposit.findUnique({ where: { id: orderId }, select: { id: true, provider: true } }) : null;
  if (!found || found.provider !== "nowpayments") {
    await logSystem(db, "WARN", "payments", "Gateway notification for an unknown order", { orderId, paymentId: payload.payment_id ?? null });
    return "unknown-order";
  }
  const kind = classifyStatus(payload.payment_status);
  return db.$transaction(async (tx) => {
    const d = await lockDeposit(tx, found.id);
    await tx.demoDeposit.update({
      where: { id: d.id },
      data: {
        providerStatus: String(payload.payment_status ?? "").slice(0, 40),
        providerPaymentId: payload.payment_id != null ? String(payload.payment_id).slice(0, 64) : undefined,
        payCurrency: payload.pay_currency ? String(payload.pay_currency).slice(0, 20) : undefined,
        actuallyPaid: payload.actually_paid != null ? String(payload.actually_paid).slice(0, 40) : undefined,
      },
    });
    if (kind === "paid") {
      const amountOk = payload.price_amount != null && dec(String(payload.price_amount)).eq(dec(d.amount));
      const currencyOk = String(payload.price_currency ?? "").toLowerCase() === cfg.priceCurrency.toLowerCase();
      if (!amountOk || !currencyOk) {
        await logSystem(tx, "ERROR", "payments", `Paid notification does not match deposit ${d.txId} — not credited`, { expected: { amount: d.amount, currency: cfg.priceCurrency }, got: { amount: payload.price_amount, currency: payload.price_currency } });
        return "mismatch" as const;
      }
      if (d.status === "CONFIRMED") return "already-processed" as const;
      if (d.status === "REJECTED") {
        await logSystem(tx, "ERROR", "payments", `Payment finished for REJECTED deposit ${d.txId} — handle manually (refund or confirm)`, { paymentId: payload.payment_id ?? null });
        return "review" as const;
      }
      const { entry } = await postLedgerEntry(tx, {
        userId: d.userId,
        type: "DEPOSIT",
        amount: d.amount,
        txId: d.txId,
        idempotencyKey: `deposit:${d.id}`,
        referenceType: "demo_deposit",
        referenceId: d.id,
        description: `Deposit confirmed by payment gateway (payment ${String(payload.payment_id ?? "")})`,
      });
      await tx.demoDeposit.update({ where: { id: d.id }, data: { status: "CONFIRMED", ledgerEntryId: entry.id, reviewedAt: new Date(), reviewNote: "confirmed by gateway notification" } });
      await notify(tx, d.userId, "notif.depositConfirmed", { amount: d.amount, txId: d.txId });
      return "credited" as const;
    }
    if (kind === "failed") {
      if (d.status !== "PENDING") return "already-processed" as const;
      await tx.demoDeposit.update({ where: { id: d.id }, data: { status: "REJECTED", reviewedAt: new Date(), reviewNote: `gateway: ${payload.payment_status}` } });
      await notify(tx, d.userId, "notif.depositRejected", { amount: d.amount, txId: d.txId });
      return "rejected" as const;
    }
    if (kind === "review") {
      await tx.demoDeposit.update({ where: { id: d.id }, data: { reviewNote: `partially paid (${String(payload.actually_paid ?? "?")} ${String(payload.pay_currency ?? "")}) — operator review required`.slice(0, 500) } });
      await logSystem(tx, "WARN", "payments", `Deposit ${d.txId} partially paid — operator review required`, { paymentId: payload.payment_id ?? null });
      return "review" as const;
    }
    return "updated" as const;
  });
}
