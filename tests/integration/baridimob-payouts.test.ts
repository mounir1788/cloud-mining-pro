import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => { process.env.PLATFORM_MODE = "live"; });

import { db, resetDb, makeUser, setSettingRaw, key } from "../helpers/db";
import { getWallet, postLedgerEntry, verifyLedgerConsistency } from "@/server/services/ledger";
import { usdToDzd } from "@/server/services/baridimob";
import { approveWithdrawal, completeWithdrawal, createDemoWithdrawal, rejectWithdrawal } from "@/server/services/withdrawals";
import { signQuery } from "@/server/integrations/binance";
import type { BinanceMatchConfig } from "@/server/services/direct-deposits";

// Placeholders used only in tests: no real RIP, key, address, transfer or transaction.
const CUSTOMER_RIP = "0".repeat(19) + "2";
const CUSTOMER = `0x${"d4".repeat(20)}`;
const OTHER = `0x${"b2".repeat(20)}`;
const BN: BinanceMatchConfig = { apiUrl: "https://binance.test.invalid", apiKey: "test-api-key-0000000000", apiSecret: "test-api-secret-000000000", network: "BSC", depositAddress: `0x${"a1".repeat(20)}` };
const hash = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;

async function admin() {
  return (await makeUser({ role: "ADMIN" })).actor;
}
async function fundedUser(amount = "1000") {
  const u = await makeUser();
  await db.$transaction((tx) => postLedgerEntry(tx, { userId: u.id, type: "DEPOSIT", amount, idempotencyKey: `fund:${u.id}` }));
  return u;
}

describe("BaridiMob conversion", () => {
  it("converts USD to dinars at the configured rate, rounding down", () => {
    expect(usdToDzd("30", "250").toString()).toBe("7500");
    expect(usdToDzd("0.333", "250").toString()).toBe("83.25");
    expect(usdToDzd("12.5", "249.99").toString()).toBe("3124.87");
  });
});

describe("BaridiMob withdrawals (deposits stay in USDT)", () => {
  beforeAll(() => { process.env.PLATFORM_MODE = "live"; });
  afterAll(() => { delete process.env.PLATFORM_MODE; });
  beforeEach(resetDb);

  it("holds the USD amount, fixes the dinars to pay, and needs the transfer reference", async () => {
    const a = await admin();
    const u = await fundedUser("100");
    const base = { amount: "30", method: "BARIDIMOB", idempotencyKey: key() };
    await expect(createDemoWithdrawal(db, u.actor, { ...base, address: "12345", name: "Ali Ben" })).rejects.toMatchObject({ code: "INVALID_RIP" });
    await expect(createDemoWithdrawal(db, u.actor, { ...base, address: CUSTOMER_RIP, name: " A " })).rejects.toMatchObject({ code: "NAME_REQUIRED" });

    const { withdrawal } = await createDemoWithdrawal(db, u.actor, { ...base, address: "0000 0000 0000 0000 00-02", name: "  Ali   Ben Salah " });
    expect(withdrawal).toMatchObject({ method: "BARIDIMOB", payoutNetwork: "BARIDIMOB", payoutAddress: CUSTOMER_RIP, payoutName: "Ali Ben Salah", fiatCurrency: "DZD", status: "PENDING" });
    expect(withdrawal.fiatAmount?.toString()).toBe("7500");
    let w = await getWallet(db, u.id);
    expect(w.availableBalance.toString()).toBe("70");
    expect(w.lockedBalance.toString()).toBe("30");

    // A later rate change does not change what this customer is owed.
    await setSettingRaw("baridimob.dzdPerUsd", "300.00");
    expect((await db.demoWithdrawal.findUniqueOrThrow({ where: { id: withdrawal.id } })).fiatAmount?.toString()).toBe("7500");

    await approveWithdrawal(db, a, withdrawal.id);
    await expect(completeWithdrawal(db, a, withdrawal.id, undefined, "")).rejects.toMatchObject({ code: "REFERENCE_REQUIRED" });
    // Binance is never consulted for a BaridiMob payout.
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const done = await completeWithdrawal(db, a, withdrawal.id, undefined, "BM-OUT-0001", { binance: BN, fetchImpl });
    expect(done).toMatchObject({ status: "COMPLETED", payoutReference: "BM-OUT-0001" });
    expect(fetchImpl).not.toHaveBeenCalled();
    w = await getWallet(db, u.id);
    expect(w.availableBalance.toString()).toBe("70");
    expect(w.lockedBalance.toString()).toBe("0");

    // One reference pays one withdrawal.
    const second = await createDemoWithdrawal(db, u.actor, { ...base, idempotencyKey: key(), address: CUSTOMER_RIP, name: "Ali Ben Salah" });
    expect(second.withdrawal.fiatAmount?.toString()).toBe("9000"); // new rate for a new request
    await approveWithdrawal(db, a, second.withdrawal.id);
    await expect(completeWithdrawal(db, a, second.withdrawal.id, undefined, "BM-OUT-0001")).rejects.toMatchObject({ code: "PAYOUT_REFERENCE_USED" });
    expect((await db.demoWithdrawal.findUniqueOrThrow({ where: { id: second.withdrawal.id } })).status).toBe("APPROVED");
    await rejectWithdrawal(db, a, second.withdrawal.id);
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("70");
    expect(await verifyLedgerConsistency(db)).toEqual([]);
  });

  it("can be switched off by the operator", async () => {
    await setSettingRaw("baridimob.withdrawalsEnabled", false);
    const u = await fundedUser("100");
    await expect(createDemoWithdrawal(db, u.actor, { amount: "30", method: "BARIDIMOB", idempotencyKey: key(), address: CUSTOMER_RIP, name: "Ali Ben" })).rejects.toMatchObject({ code: "INVALID_METHOD" });
  });
});

type WRec = { id: string; amount: string; transactionFee?: string; status?: number; address?: string; network?: string; txId?: string; coin?: string };
const wrec = (r: WRec) => ({
  id: r.id, amount: r.amount, transactionFee: r.transactionFee ?? "0", coin: r.coin ?? "USDT", status: r.status ?? 6,
  address: r.address ?? CUSTOMER, network: r.network ?? "BSC", txId: r.txId ?? "", applyTime: "2026-12-05 10:00:00", transferType: 0,
});

/** Mocked Binance withdraw history; every request's signature and API-key header are checked. */
function binance(rows: () => unknown[]) {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    expect(url.origin + url.pathname).toBe(`${BN.apiUrl}/sapi/v1/capital/withdraw/history`);
    expect((init?.headers as Record<string, string>)["X-MBX-APIKEY"]).toBe(BN.apiKey);
    const [query, signature] = url.search.slice(1).split("&signature=");
    expect(signature).toBe(signQuery(query, BN.apiSecret));
    expect(url.searchParams.get("coin")).toBe("USDT");
    return new Response(JSON.stringify(rows()), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
}

describe("USDT (BEP20) payouts verified in the operator's Binance withdraw history", () => {
  beforeAll(() => { process.env.PLATFORM_MODE = "live"; });
  afterAll(() => { delete process.env.PLATFORM_MODE; });
  beforeEach(resetDb);

  async function approved(amount = "30") {
    const a = await admin();
    const u = await fundedUser("100");
    const { withdrawal } = await createDemoWithdrawal(db, u.actor, { amount, method: "CRYPTO_ADDRESS", network: "USDT_BEP20", address: CUSTOMER, idempotencyKey: key() });
    await approveWithdrawal(db, a, withdrawal.id);
    return { a, u, w: withdrawal };
  }

  it("completes only with a completed withdrawal of the right amount to the customer's address", async () => {
    const { a, u, w } = await approved("30");
    const rows = [
      wrec({ id: "w-other", amount: "30", address: OTHER, txId: hash(1) }),
      wrec({ id: "w-eth", amount: "30", network: "ETH", txId: hash(2) }),
      wrec({ id: "w-busy", amount: "30", status: 4, txId: hash(3) }),
      wrec({ id: "w-low", amount: "20", transactionFee: "0.5", txId: hash(4) }),
      wrec({ id: "w-ok", amount: "29.7", transactionFee: "0.3", txId: hash(5).toUpperCase().replace("0X", "0x") }),
    ];
    const deps = { binance: BN, fetchImpl: binance(() => rows) };
    const complete = (ref: string) => completeWithdrawal(db, a, w.id, undefined, ref, deps);
    await expect(complete("w-missing")).rejects.toMatchObject({ code: "PAYOUT_NOT_FOUND" });
    await expect(complete("w-other")).rejects.toMatchObject({ code: "PAYOUT_MISMATCH", meta: { address: OTHER, network: "BSC" } });
    await expect(complete("w-eth")).rejects.toMatchObject({ code: "PAYOUT_MISMATCH" });
    await expect(complete(hash(3))).rejects.toMatchObject({ code: "PAYOUT_NOT_COMPLETED", meta: { status: 4 } });
    await expect(complete("w-low")).rejects.toMatchObject({ code: "PAYOUT_AMOUNT_LOW", meta: { sent: "20", expected: "30" } });
    expect((await db.demoWithdrawal.findUniqueOrThrow({ where: { id: w.id } })).status).toBe("APPROVED");

    // By Binance ID: the stored reference is the blockchain hash, so the same payout cannot be reused by hash.
    const done = await complete("w-ok");
    expect(done).toMatchObject({ status: "COMPLETED", payoutReference: hash(5) });
    expect((await getWallet(db, u.id)).lockedBalance.toString()).toBe("0");

    const next = await approved("30");
    const again = (ref: string) => completeWithdrawal(db, next.a, next.w.id, undefined, ref, deps);
    await expect(again(hash(5))).rejects.toMatchObject({ code: "PAYOUT_REFERENCE_USED" });
    await expect(again("w-ok")).rejects.toMatchObject({ code: "PAYOUT_REFERENCE_USED" });
    expect(await verifyLedgerConsistency(db)).toEqual([]);
  });

  it("an internal Binance transfer without a hash is stored by its Binance reference", async () => {
    const { a, w } = await approved("10");
    const deps = { binance: BN, fetchImpl: binance(() => [wrec({ id: "88001", amount: "10", txId: "Off-chain transfer 88001" })]) };
    const done = await completeWithdrawal(db, a, w.id, undefined, "88001", deps);
    expect(done.payoutReference).toBe("binance:Off-chain transfer 88001");
  });

  it("without a Binance key, the operator's reference is recorded as entered", async () => {
    const { a, w } = await approved("10");
    const done = await completeWithdrawal(db, a, w.id, undefined, hash(7).toUpperCase().replace("0X", "0x"), { binance: null });
    expect(done.payoutReference).toBe(hash(7));
  });
});
