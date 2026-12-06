"use server";

import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { requireUser, type AuthContext } from "@/server/auth/current";
import { getSetting } from "@/server/services/settings";
import { createDemoDeposit, createGatewayDeposit } from "@/server/services/deposits";
import { createDirectDeposit, recheckDirectDeposit, submitDirectTxHash } from "@/server/services/direct-deposits";
import { isLiveMode } from "@/lib/mode";
import { createDemoWithdrawal } from "@/server/services/withdrawals";
import { activatePlan } from "@/server/services/plans";
import { run, str, type ActionResult } from "./result";

/** Wallet operations require a verified e-mail when the platform setting says so. */
async function requireWalletUser(): Promise<AuthContext> {
  const ctx = await requireUser();
  if (!ctx.user.emailVerifiedAt && (await getSetting(db, "auth.requireEmailVerification"))) throw new AppError("EMAIL_NOT_VERIFIED");
  return ctx;
}

export type DepositResultData = { txId: string; amount: string; status: string; method: string; createdAt: string; duplicate: boolean; paymentUrl?: string | null };

export async function depositAction(_prev: ActionResult<DepositResultData>, form: FormData): Promise<ActionResult<DepositResultData>> {
  return run(async () => {
    const { actor } = await requireWalletUser();
    if (isLiveMode()) {
      // Live: create the gateway invoice; the client sends the customer to the gateway's page.
      const d = await createGatewayDeposit(db, actor, { amount: str(form, "amount").trim(), idempotencyKey: str(form, "idempotencyKey") });
      return {
        ok: true,
        message: "deposit.redirecting",
        data: { txId: d.txId, amount: d.amount.toString(), status: d.status, method: d.method, createdAt: d.createdAt.toISOString(), duplicate: false, paymentUrl: d.paymentUrl },
      };
    }
    const { deposit, duplicate } = await createDemoDeposit(db, actor, {
      amount: str(form, "amount").trim(),
      method: str(form, "method"),
      idempotencyKey: str(form, "idempotencyKey"),
    });
    return {
      ok: true,
      message: duplicate ? "deposit.duplicate" : deposit.status === "CONFIRMED" ? "deposit.confirmed" : "deposit.pending",
      data: { txId: deposit.txId, amount: deposit.amount.toString(), status: deposit.status, method: deposit.method, createdAt: deposit.createdAt.toISOString(), duplicate },
    };
  });
}

/** Live mode: opens a direct USDT (BEP20) deposit of any amount; the page then shows the address. */
export async function directDepositAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requireWalletUser();
    await createDirectDeposit(db, actor, { idempotencyKey: str(form, "idempotencyKey") });
    return { ok: true, message: "deposit.directCreated" };
  });
}

/** Live mode: the customer enters the TxID of his transfer; it is verified immediately. */
export async function directTxHashAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requireWalletUser();
    const outcome = await submitDirectTxHash(db, actor, { depositId: str(form, "depositId"), txHash: str(form, "txHash") });
    // Saved, but not verifiable right now: shown as an error; the worker keeps retrying.
    if (outcome === "exchange_error") return { ok: false, error: "EXCHANGE_UNAVAILABLE" };
    if (outcome === "rpc_error") return { ok: false, error: "CHAIN_UNAVAILABLE" };
    return { ok: true, message: `deposit.directOutcome.${outcome}` };
  });
}

/** Live mode: re-checks a transfer on demand (same verification as the worker: on-chain hash or Binance history). */
export async function directRecheckAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { user } = await requireWalletUser();
    const id = str(form, "depositId");
    const d = await db.demoDeposit.findUnique({ where: { id }, select: { userId: true } });
    if (!d || d.userId !== user.id) throw new AppError("NOT_FOUND");
    const outcome = await recheckDirectDeposit(db, id);
    // Verification temporarily impossible: shown as an error, the worker keeps retrying.
    if (outcome === "exchange_error") return { ok: false, error: "EXCHANGE_UNAVAILABLE" };
    if (outcome === "rpc_error") return { ok: false, error: "CHAIN_UNAVAILABLE" };
    return { ok: true, message: `deposit.directOutcome.${outcome}` };
  });
}

export async function withdrawAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requireWalletUser();
    const { duplicate } = await createDemoWithdrawal(db, actor, {
      amount: str(form, "amount").trim(),
      method: str(form, "method"),
      destinationLabel: str(form, "destinationLabel"),
      network: str(form, "network"),
      address: str(form, "address"),
      name: str(form, "name"),
      idempotencyKey: str(form, "idempotencyKey"),
    });
    return { ok: true, message: duplicate ? "deposit.duplicate" : "withdraw.submitted" };
  });
}

export async function activatePlanAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requireWalletUser();
    const { duplicate } = await activatePlan(db, actor, { planId: str(form, "planId"), idempotencyKey: str(form, "idempotencyKey") });
    return { ok: true, message: duplicate ? "deposit.duplicate" : "admin.done" };
  });
}
