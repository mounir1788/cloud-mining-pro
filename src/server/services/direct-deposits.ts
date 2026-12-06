import type { Db, Tx } from "@/lib/db";
import { isUniqueViolation } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { dec, toDb } from "@/lib/money";
import { generateTxId } from "@/lib/ids";
import { isLiveMode } from "@/lib/mode";
import { env, binanceConfigured, bscRpcConfigured } from "@/lib/env";
import { postLedgerEntry } from "./ledger";
import { logSystem, writeAudit, type Actor } from "./audit";
import { notify } from "./notifications";
import { fromBaseUnits, inspectUsdtTransfer, TX_HASH_RE, type BscConfig, type TransferInspection } from "@/server/integrations/bsc";
import { BINANCE_STATUS, fetchUsdtDeposits, type BinanceConfig, type BinanceDeposit } from "@/server/integrations/binance";

/**
 * Live mode — direct USDT (BEP20) deposits of ANY amount to the operator's own address.
 *
 * 1. The customer opens a deposit: he gets the operator's address (no amount is imposed).
 * 2. He sends any amount of USDT on BNB Smart Chain, then enters the transaction ID (TxID):
 *    the blockchain hash (0x…) or, for a Binance-to-Binance transfer, the ID Binance shows.
 * 3. The server finds that transfer — in the operator's Binance deposit history (read-only API key)
 *    or on-chain (JSON-RPC) — checks coin, network, recipient, success and that it was sent after the
 *    customer opened his deposit, and credits EXACTLY the amount received. Once: a TxID, a Binance
 *    deposit and a blockchain hash can each back only one deposit (row locks + unique columns).
 * The platform never generates addresses or hashes: the address is the operator's, the TxID the customer's.
 */

export const DIRECT_NETWORK = "USDT_BEP20";
export const DIRECT_PROVIDER = "bsc-direct";
/** An opened deposit accepts a TxID for this long; a TxID not found keeps being re-checked as long again. */
const TTL_MS = 72 * 3600_000;
/** A transfer must be sent after the customer opened a deposit (minus this clock tolerance). */
const CLOCK_SKEW_MS = 5 * 60_000;
const BINANCE_REF = "binance:";
/** Binance internal-transfer IDs and other exchange references (format not fixed by Binance's docs). */
const REF_RE = /^[A-Za-z0-9][A-Za-z0-9 _:.\-]{4,99}$/;
/** Statuses re-checked by the worker. */
const RECHECK = ["submitted", "confirming", "not_found", "rpc_error", "exchange_error"];
/** Statuses after which the customer may enter another TxID. */
const RELEASED = ["awaiting_transfer", "tx_failed", "no_transfer", "too_old", "tx_used", "not_found"];

export type BinanceMatchConfig = BinanceConfig & { depositAddress: string };
export type DirectDeps = { config?: BscConfig | null; binance?: BinanceMatchConfig | null; fetchImpl?: typeof fetch; now?: Date };

/** On-chain verification of a 0x hash: needs BSC_DEPOSIT_ADDRESS + BSC_RPC_URL. */
export function bscConfig(): BscConfig | null {
  if (!bscRpcConfigured()) return null;
  const e = env();
  return { rpcUrl: e.BSC_RPC_URL!, depositAddress: e.BSC_DEPOSIT_ADDRESS!, usdtContract: e.BSC_USDT_CONTRACT };
}

/** Verification in the operator's Binance deposit history: needs BSC_DEPOSIT_ADDRESS + a read-only key. */
export function binanceConfig(): BinanceMatchConfig | null {
  if (!binanceConfigured()) return null;
  const e = env();
  return { apiUrl: e.BINANCE_API_URL.replace(/\/+$/, ""), apiKey: e.BINANCE_API_KEY!, apiSecret: e.BINANCE_API_SECRET!, network: e.BINANCE_DEPOSIT_NETWORK, depositAddress: e.BSC_DEPOSIT_ADDRESS! };
}

const rpcOf = (deps: DirectDeps) => (deps.config === undefined ? bscConfig() : deps.config);
const binanceOf = (deps: DirectDeps) => (deps.binance === undefined ? binanceConfig() : deps.binance);

function assertConfigured(deps: DirectDeps) {
  if (!rpcOf(deps) && !binanceOf(deps)) throw new AppError("DIRECT_NOT_CONFIGURED");
}

/** A TxID as entered → a blockchain hash (lower-case) or an exchange reference. */
export function parseTxId(input: string, deps: DirectDeps = {}): { hash: string | null; ref: string | null } {
  const v = input.trim();
  if (/^0x[0-9a-fA-F]{64}$/.test(v)) return { hash: v.toLowerCase(), ref: null };
  // Exchange references can only be checked in the Binance history.
  if (binanceOf(deps) && REF_RE.test(v)) return { hash: null, ref: v };
  throw new AppError(binanceOf(deps) ? "INVALID_TXID" : "INVALID_TX_HASH");
}

const claimOf = (d: { txHash: string | null; providerPaymentId: string | null }) => d.txHash ?? d.providerPaymentId;

/** Opens a deposit (or returns the customer's open one): shows the address, no amount imposed. */
export async function createDirectDeposit(db: Db, actor: Actor & { id: string }, input: { idempotencyKey: string }, deps: DirectDeps = {}) {
  if (!isLiveMode()) throw new AppError("INVALID_METHOD");
  assertConfigured(deps);
  const now = deps.now ?? new Date();
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(input.idempotencyKey)) throw new AppError("INVALID_REQUEST");
  try {
    return await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`direct:${actor.id}`}))`;
      const existing = await tx.demoDeposit.findUnique({ where: { userId_idempotencyKey: { userId: actor.id, idempotencyKey: input.idempotencyKey } } });
      if (existing) return existing;
      const open = await tx.demoDeposit.findFirst({
        where: { userId: actor.id, method: "CRYPTO_DIRECT", status: "PENDING", txHash: null, providerPaymentId: null, expiresAt: { gt: now } },
        orderBy: { createdAt: "desc" },
      });
      if (open) return open;
      const created = await tx.demoDeposit.create({
        data: {
          txId: generateTxId("DEP"), userId: actor.id, amount: "0", method: "CRYPTO_DIRECT", provider: DIRECT_PROVIDER,
          network: DIRECT_NETWORK, providerStatus: "awaiting_transfer", expiresAt: new Date(now.getTime() + TTL_MS),
          idempotencyKey: input.idempotencyKey,
        },
      });
      await writeAudit(tx, actor, { action: "deposit.create", entityType: "demo_deposit", entityId: created.id, after: { provider: DIRECT_PROVIDER, txId: created.txId } });
      return created;
    });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    return db.demoDeposit.findUniqueOrThrow({ where: { userId_idempotencyKey: { userId: actor.id, idempotencyKey: input.idempotencyKey } } });
  }
}

async function lockDirect(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "demo_deposits" WHERE "id" = ${id} FOR UPDATE`;
  if (!rows[0]) throw new AppError("NOT_FOUND");
  return tx.demoDeposit.findUniqueOrThrow({ where: { id } });
}

/** The customer enters the TxID of the transfer he sent; it is verified right away. */
export async function submitDirectTxHash(db: Db, actor: Actor & { id: string }, input: { depositId: string; txHash: string }, deps: DirectDeps = {}) {
  if (!isLiveMode()) throw new AppError("INVALID_METHOD");
  assertConfigured(deps);
  const now = deps.now ?? new Date();
  const { hash, ref } = parseTxId(input.txHash, deps);
  try {
    await db.$transaction(async (tx) => {
      const d = await lockDirect(tx, input.depositId);
      if (d.userId !== actor.id || d.method !== "CRYPTO_DIRECT") throw new AppError("NOT_FOUND");
      if (d.status !== "PENDING") throw new AppError("INVALID_STATUS");
      if (claimOf(d) && claimOf(d) === (hash ?? ref)) return;
      if (claimOf(d) && !RELEASED.includes(d.providerStatus ?? "")) throw new AppError("UNDER_REVIEW");
      if (d.expiresAt && d.expiresAt.getTime() < now.getTime()) throw new AppError("DEPOSIT_EXPIRED");
      if (ref) {
        // Exchange references are not a unique column: serialise and check by hand.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`txref:${ref.toLowerCase()}`}))`;
        const used = await tx.demoDeposit.count({
          where: { providerPaymentId: { equals: ref, mode: "insensitive" }, method: "CRYPTO_DIRECT", status: { in: ["PENDING", "CONFIRMED"] }, id: { not: d.id } },
        });
        if (used) throw new AppError("TX_ALREADY_USED");
      }
      await tx.demoDeposit.update({ where: { id: d.id }, data: { txHash: hash, providerPaymentId: ref, providerStatus: "submitted" } });
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError("TX_ALREADY_USED");
    throw e;
  }
  const outcome = await verifyDirectDeposit(db, input.depositId, deps);
  const userError: Partial<Record<DirectOutcome, string>> = { failed: "TX_FAILED", no_transfer: "TX_NOT_TO_US", too_old: "TX_TOO_OLD", used: "TX_ALREADY_USED" };
  if (userError[outcome]) throw new AppError(userError[outcome]!);
  return outcome;
}

export type DirectOutcome = "credited" | "confirming" | "not_found" | "failed" | "no_transfer" | "too_old" | "used" | "rpc_error" | "exchange_error" | "skipped";

/**
 * Earliest moment a transfer may have been sent for this deposit: when the customer opened it, or an
 * earlier deposit he opened shortly before (so two transfers after one "open" can both be claimed).
 */
async function sentAfter(db: Db | Tx, d: { userId: string; createdAt: Date }): Promise<number> {
  const first = await db.demoDeposit.findFirst({
    where: { userId: d.userId, method: "CRYPTO_DIRECT", createdAt: { gte: new Date(d.createdAt.getTime() - TTL_MS), lte: d.createdAt } },
    orderBy: { createdAt: "asc" },
    select: { createdAt: true },
  });
  return (first?.createdAt ?? d.createdAt).getTime() - CLOCK_SKEW_MS;
}

type Found =
  | { kind: "error"; outcome: "rpc_error" | "exchange_error" }
  | { kind: "missing" }
  | { kind: "invalid"; outcome: "failed" | "no_transfer" }
  | { kind: "transfer"; sentAt: number; amount: string; ready: boolean; externalRef: string | null; hash: string | null; note: string; description: string };

/** Applies what was found to the deposit, under its row lock. Idempotent. */
async function settle(db: Db, depositId: string, claim: string, found: Found): Promise<DirectOutcome> {
  return db.$transaction(async (tx) => {
    const d = await lockDirect(tx, depositId);
    if (d.status !== "PENDING" || claimOf(d) !== claim) return "skipped" as const;
    const set = (data: Record<string, unknown>) => tx.demoDeposit.update({ where: { id: d.id }, data });
    // A wrong TxID is released so the customer can enter the right one.
    const release = { txHash: null, providerPaymentId: null };

    if (found.kind === "error") { await set({ providerStatus: found.outcome }); return found.outcome; }
    if (found.kind === "missing") { await set({ providerStatus: "not_found" }); return "not_found" as const; }
    if (found.kind === "invalid") { await set({ ...release, providerStatus: found.outcome === "failed" ? "tx_failed" : "no_transfer" }); return found.outcome; }
    if (found.sentAt < (await sentAfter(tx, d))) { await set({ ...release, providerStatus: "too_old" }); return "too_old" as const; }
    const amount = toDb(found.amount);
    if (dec(amount).lte(0)) { await set({ ...release, providerStatus: "no_transfer" }); return "no_transfer" as const; }
    // The same transfer already backs another deposit (by its Binance record or its blockchain hash).
    const taken = await tx.demoDeposit.count({
      where: {
        id: { not: d.id },
        OR: [
          ...(found.externalRef ? [{ externalRef: found.externalRef }] : []),
          ...(found.hash && found.hash !== d.txHash ? [{ txHash: found.hash }] : []),
        ],
      },
    });
    if (taken && (found.externalRef || (found.hash && found.hash !== d.txHash))) { await set({ ...release, providerStatus: "tx_used" }); return "used" as const; }
    if (!found.ready) { await set({ providerStatus: "confirming", actuallyPaid: found.amount, payCurrency: DIRECT_NETWORK }); return "confirming" as const; }

    await tx.demoDeposit.update({ where: { id: d.id }, data: { amount } });
    const { entry } = await postLedgerEntry(tx, {
      userId: d.userId,
      type: "DEPOSIT",
      amount,
      txId: d.txId,
      idempotencyKey: `deposit:${d.id}`,
      referenceType: "demo_deposit",
      referenceId: d.id,
      description: found.description,
    });
    await set({
      status: "CONFIRMED", ledgerEntryId: entry.id, externalRef: found.externalRef, txHash: d.txHash ?? found.hash,
      providerStatus: "verified", actuallyPaid: found.amount, payCurrency: DIRECT_NETWORK, reviewedAt: new Date(), reviewNote: found.note,
    });
    await notify(tx, d.userId, "notif.depositConfirmed", { amount, txId: d.txId });
    return "credited" as const;
  });
}

function fromBinance(r: BinanceDeposit | undefined, bn: BinanceMatchConfig): Found {
  if (!r) return { kind: "missing" };
  if (r.coin !== "USDT" || r.network !== bn.network || (r.address && r.address.toLowerCase() !== bn.depositAddress.toLowerCase())) return { kind: "invalid", outcome: "no_transfer" };
  if (r.status === BINANCE_STATUS.REJECTED || r.status === BINANCE_STATUS.WRONG) return { kind: "invalid", outcome: "failed" };
  const hash = TX_HASH_RE.test(r.txId.trim().toLowerCase()) ? r.txId.trim().toLowerCase() : null;
  return {
    kind: "transfer",
    sentAt: r.insertTime,
    amount: r.amount,
    // Credited only once Binance marks it successful and releases it (travel rule).
    ready: r.status === BINANCE_STATUS.SUCCESS && r.travelRuleStatus === 0,
    externalRef: BINANCE_REF + r.id,
    hash,
    note: `received on Binance, deposit ${r.id}`,
    description: hash ? `USDT (BEP20) deposit received on Binance (tx ${hash})` : `USDT (BEP20) deposit received on Binance (transfer ${r.txId})`,
  };
}

function fromChain(seen: TransferInspection, hash: string): Found {
  if (seen.state === "not_found") return { kind: "missing" };
  if (seen.state === "failed") return { kind: "invalid", outcome: "failed" };
  if (seen.state === "no_transfer") return { kind: "invalid", outcome: "no_transfer" };
  return {
    kind: "transfer",
    sentAt: seen.timestamp.getTime(),
    amount: fromBaseUnits(seen.value),
    ready: seen.finalized,
    externalRef: null,
    hash,
    note: `verified on-chain, block ${seen.blockNumber}`,
    description: `USDT (BEP20) deposit verified on-chain (tx ${hash})`,
  };
}

type Claimed = { id: string; createdAt: Date; txHash: string | null; providerPaymentId: string | null };

/** Verifies claimed deposits: with one Binance history read when configured, otherwise on-chain one by one. */
async function verifyMany(db: Db, deposits: Claimed[], deps: DirectDeps): Promise<Map<string, DirectOutcome>> {
  const outcomes = new Map<string, DirectOutcome>();
  const bn = binanceOf(deps);
  const now = deps.now ?? new Date();
  if (bn) {
    let records: BinanceDeposit[] | null = null;
    try {
      // From the earliest moment any of these transfers may have been sent (see sentAfter), to now.
      const startTime = Math.max(Math.min(...deposits.map((d) => d.createdAt.getTime())) - TTL_MS - CLOCK_SKEW_MS, now.getTime() - 80 * 24 * 3600_000);
      records = await fetchUsdtDeposits(bn, { startTime, endTime: now.getTime() }, deps.fetchImpl, now.getTime());
    } catch (e) {
      await logSystem(db, "WARN", "payments", "Binance deposit history unavailable", { error: e instanceof Error ? e.message : String(e) });
    }
    for (const d of deposits) {
      const claim = claimOf(d)!;
      const r = records?.find((x) => x.txId.trim().toLowerCase() === claim.toLowerCase());
      outcomes.set(d.id, await settle(db, d.id, claim, records ? fromBinance(r, bn) : { kind: "error", outcome: "exchange_error" }));
    }
    return outcomes;
  }
  const cfg = rpcOf(deps);
  for (const d of deposits) {
    if (!cfg || !d.txHash) { outcomes.set(d.id, "skipped"); continue; }
    let found: Found;
    try {
      found = fromChain(await inspectUsdtTransfer(cfg, d.txHash, deps.fetchImpl), d.txHash);
    } catch (e) {
      await logSystem(db, "WARN", "payments", "BSC RPC error while verifying a deposit", { error: e instanceof Error ? e.message : String(e) });
      found = { kind: "error", outcome: "rpc_error" };
    }
    outcomes.set(d.id, await settle(db, d.id, d.txHash, found));
  }
  return outcomes;
}

/** Verifies one deposit's TxID and credits the amount received when everything matches. Idempotent. */
export async function verifyDirectDeposit(db: Db, depositId: string, deps: DirectDeps = {}): Promise<DirectOutcome> {
  assertConfigured(deps);
  const d = await db.demoDeposit.findUnique({ where: { id: depositId } });
  if (!d || d.method !== "CRYPTO_DIRECT" || d.status !== "PENDING" || !claimOf(d)) return "skipped";
  return (await verifyMany(db, [d], deps)).get(d.id) ?? "skipped";
}

const recentChecks = new Map<string, number>();

/** "Check again" from the customer (throttled to protect the exchange API and the RPC). */
export async function recheckDirectDeposit(db: Db, depositId: string, deps: DirectDeps = {}): Promise<DirectOutcome> {
  const nowMs = (deps.now ?? new Date()).getTime();
  if ((recentChecks.get(depositId) ?? 0) > nowMs - 15_000) return "not_found";
  recentChecks.set(depositId, nowMs);
  if (recentChecks.size > 5000) recentChecks.clear();
  return verifyDirectDeposit(db, depositId, deps);
}

/** Open direct deposits of a customer: not yet credited, and still valid or already reported. */
export async function listOpenDirectDeposits(db: Db, userId: string, now: Date = new Date()) {
  return db.demoDeposit.findMany({
    where: {
      userId, method: "CRYPTO_DIRECT", status: "PENDING",
      OR: [{ txHash: { not: null } }, { providerPaymentId: { not: null } }, { expiresAt: { gt: now } }],
    },
    orderBy: { createdAt: "desc" },
  });
}

/** Worker: re-checks entered TxIDs, removes deposits opened but never used, expires TxIDs never found. */
export async function processDirectDeposits(db: Db, deps: DirectDeps = {}) {
  if (!isLiveMode() || (!rpcOf(deps) && !binanceOf(deps))) return { checked: 0, credited: 0, expired: 0 };
  const now = deps.now ?? new Date();
  const toCheck = await db.demoDeposit.findMany({
    where: { method: "CRYPTO_DIRECT", status: "PENDING", providerStatus: { in: RECHECK }, OR: [{ txHash: { not: null } }, { providerPaymentId: { not: null } }] },
    orderBy: { updatedAt: "asc" },
    take: 100,
    select: { id: true, createdAt: true, txHash: true, providerPaymentId: true },
  });
  const outcomes = toCheck.length ? await verifyMany(db, toCheck, deps) : new Map<string, DirectOutcome>();
  const credited = [...outcomes.values()].filter((o) => o === "credited").length;
  // The exchange or the chain could not be read: expire nothing this round.
  if ([...outcomes.values()].some((o) => o === "exchange_error" || o === "rpc_error")) return { checked: toCheck.length, credited, expired: 0 };

  // Opened but never used: nothing claimed, no money involved — removed instead of showing a failed deposit.
  const abandoned = await db.demoDeposit.deleteMany({
    where: { method: "CRYPTO_DIRECT", status: "PENDING", txHash: null, providerPaymentId: null, ledgerEntryId: null, amount: 0, expiresAt: { lt: now } },
  });
  // A TxID that never appeared within a further period.
  const stale = await db.demoDeposit.findMany({
    where: {
      method: "CRYPTO_DIRECT", status: "PENDING", providerStatus: { in: ["not_found", "rpc_error", "exchange_error"] },
      expiresAt: { lt: new Date(now.getTime() - TTL_MS) },
    },
    select: { id: true },
  });
  let expired = abandoned.count;
  for (const s of stale) {
    expired += await db.$transaction(async (tx) => {
      const d = await lockDirect(tx, s.id);
      if (d.status !== "PENDING") return 0;
      await tx.demoDeposit.update({ where: { id: d.id }, data: { status: "REJECTED", reviewedAt: now, reviewNote: "transaction not found" } });
      await notify(tx, d.userId, "notif.depositRejected", { amount: toDb(d.amount), txId: d.txId });
      return 1;
    });
  }
  return { checked: toCheck.length, credited, expired };
}
