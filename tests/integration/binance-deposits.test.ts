import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => { process.env.PLATFORM_MODE = "live"; });

import { db, resetDb, makeUser, key } from "../helpers/db";
import { getWallet, verifyLedgerConsistency } from "@/server/services/ledger";
import { createDirectDeposit, processDirectDeposits, recheckDirectDeposit, submitDirectTxHash, type BinanceMatchConfig } from "@/server/services/direct-deposits";
import { fetchUsdtDeposits, signQuery } from "@/server/integrations/binance";

// Placeholders used only in tests: no real key, address, deposit or transaction.
const OUR = `0x${"a1".repeat(20)}`;
const OTHER = `0x${"b2".repeat(20)}`;
const BN: BinanceMatchConfig = { apiUrl: "https://binance.test.invalid", apiKey: "test-api-key-0000000000", apiSecret: "test-api-secret-000000000", network: "BSC", depositAddress: OUR };
const hash = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;
let seq = 0;

type Rec = { id?: string; amount: string; network?: string; address?: string; status?: number; txId?: string; insertTime?: number; travelRuleStatus?: number; coin?: string };
const rec = (r: Rec) => ({
  id: r.id ?? String(++seq), amount: r.amount, coin: r.coin ?? "USDT", network: r.network ?? "BSC", status: r.status ?? 1,
  address: r.address ?? OUR, addressTag: "", txId: r.txId ?? `Off-chain transfer ${seq}`, insertTime: r.insertTime ?? Date.now(),
  transferType: 0, confirmTimes: "1/1", unlockConfirm: 0, walletType: 0, travelRuleStatus: r.travelRuleStatus ?? 0,
});

/** Mocked Binance deposit history; every request's signature and API-key header are checked. */
function binance(rows: () => unknown, status = 200) {
  const calls: URL[] = [];
  const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(url);
    expect(url.origin + url.pathname).toBe(`${BN.apiUrl}/sapi/v1/capital/deposit/hisrec`);
    expect((init?.headers as Record<string, string>)["X-MBX-APIKEY"]).toBe(BN.apiKey);
    const raw = url.search.slice(1);
    const [query, signature] = raw.split("&signature=");
    expect(signature).toBe(signQuery(query, BN.apiSecret));
    expect(url.searchParams.get("coin")).toBe("USDT");
    const body = status === 200 ? rows() : { code: 0, msg: "Service unavailable from a restricted location" };
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

const deps = (fetchImpl: typeof fetch, extra: object = {}) => ({ config: null, binance: BN, fetchImpl, ...extra });

describe("Binance request signing", () => {
  it("matches the HMAC-SHA256 example of the official documentation", () => {
    expect(signQuery(
      "symbol=LTCBTC&side=BUY&type=LIMIT&timeInForce=GTC&quantity=1&price=0.1&recvWindow=5000&timestamp=1499827319559",
      "NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j",
    )).toBe("c8db56825ae71d6d79447849e617115f4a920fa2acdcab2b053c4b2838bd6b71");
  });

  it("pages through the history and rejects windows of 90 days or more", async () => {
    const page = Array.from({ length: 1000 }, () => rec({ amount: "1" }));
    let n = 0;
    const b = binance(() => (n++ === 0 ? page : [rec({ amount: "2" })]));
    const all = await fetchUsdtDeposits(BN, { startTime: 0, endTime: 3600_000 }, b.fetchImpl);
    expect(all).toHaveLength(1001);
    expect(b.calls.map((u) => u.searchParams.get("offset"))).toEqual(["0", "1000"]);
    await expect(fetchUsdtDeposits(BN, { startTime: 0, endTime: 90 * 24 * 3600_000 }, b.fetchImpl)).rejects.toMatchObject({ code: "EXCHANGE_UNAVAILABLE" });
  });
});

describe("direct deposits of any amount verified in the operator's Binance account", () => {
  beforeAll(() => { process.env.PLATFORM_MODE = "live"; });
  afterAll(() => { delete process.env.PLATFORM_MODE; });
  beforeEach(async () => {
    await resetDb();
  });
  const open = async (u: Awaited<ReturnType<typeof makeUser>>) => createDirectDeposit(db, u.actor, { idempotencyKey: key() }, { config: null, binance: BN });

  it("credits a Binance-to-Binance transfer by its ID with exactly the amount received — once", async () => {
    const u = await makeUser();
    const d = await open(u);
    let rows = [rec({ id: "777001", amount: "123.45", status: 0, txId: "Off-chain transfer 777001" })];
    const b = binance(() => rows);

    // Still arriving on Binance: nothing credited yet.
    expect(await submitDirectTxHash(db, u.actor, { depositId: d.id, txHash: "  Off-chain transfer 777001 " }, deps(b.fetchImpl))).toBe("confirming");
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("0");

    rows = [rec({ id: "777001", amount: "123.45", status: 1, txId: "Off-chain transfer 777001" })];
    // Worker and the customer's "check again" at the same time: one credit.
    const [run, manual] = await Promise.all([processDirectDeposits(db, deps(b.fetchImpl)), recheckDirectDeposit(db, d.id, deps(b.fetchImpl))]);
    expect(run.credited + (manual === "credited" ? 1 : 0)).toBe(1);
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("123.45");
    const stored = await db.demoDeposit.findUniqueOrThrow({ where: { id: d.id } });
    expect(stored).toMatchObject({ status: "CONFIRMED", externalRef: "binance:777001", providerPaymentId: "Off-chain transfer 777001", txHash: null, providerStatus: "verified", actuallyPaid: "123.45" });
    expect(stored.amount.toString()).toBe("123.45");
    expect((await processDirectDeposits(db, deps(b.fetchImpl))).credited).toBe(0);

    // Another customer entering the same ID gets nothing.
    const v = await makeUser();
    const dv = await open(v);
    await expect(submitDirectTxHash(db, v.actor, { depositId: dv.id, txHash: "off-chain TRANSFER 777001" }, deps(b.fetchImpl))).rejects.toMatchObject({ code: "TX_ALREADY_USED" });
    expect(await db.ledgerEntry.count({ where: { type: "DEPOSIT" } })).toBe(1);
    expect(await verifyLedgerConsistency(db)).toEqual([]);
  });

  it("credits an external transfer by its blockchain hash, and never twice", async () => {
    const u = await makeUser();
    const d = await open(u);
    const b = binance(() => [rec({ id: "900", amount: "50", txId: hash(9) })]);
    expect(await submitDirectTxHash(db, u.actor, { depositId: d.id, txHash: hash(9) }, deps(b.fetchImpl))).toBe("credited");
    expect(await db.demoDeposit.findUniqueOrThrow({ where: { id: d.id } })).toMatchObject({ txHash: hash(9), externalRef: "binance:900" });
    const v = await makeUser();
    const dv = await open(v);
    await expect(submitDirectTxHash(db, v.actor, { depositId: dv.id, txHash: hash(9) }, deps(b.fetchImpl))).rejects.toMatchObject({ code: "TX_ALREADY_USED" });
    expect((await getWallet(db, v.id)).availableBalance.toString()).toBe("0");
  });

  it("refuses other networks, other addresses, rejected and older transfers; waits for the travel rule", async () => {
    const u = await makeUser();
    const d = await open(u);
    const created = d.createdAt.getTime();
    const b = binance(() => [
      rec({ id: "1", amount: "10", network: "ETH", txId: "REF-NETWORK-1" }),
      rec({ id: "2", amount: "10", address: OTHER, txId: "REF-ADDRESS-2" }),
      rec({ id: "3", amount: "10", status: 7, txId: "REF-WRONG-3" }),
      rec({ id: "4", amount: "10", insertTime: created - 3600_000, txId: "REF-OLD-4" }),
      rec({ id: "5", amount: "10", travelRuleStatus: 1, txId: "REF-TRAVEL-5" }),
    ]);
    const submit = (txHash: string) => submitDirectTxHash(db, u.actor, { depositId: d.id, txHash }, deps(b.fetchImpl));
    await expect(submit("REF-NETWORK-1")).rejects.toMatchObject({ code: "TX_NOT_TO_US" });
    await expect(submit("REF-ADDRESS-2")).rejects.toMatchObject({ code: "TX_NOT_TO_US" });
    await expect(submit("REF-WRONG-3")).rejects.toMatchObject({ code: "TX_FAILED" });
    await expect(submit("REF-OLD-4")).rejects.toMatchObject({ code: "TX_TOO_OLD" });
    await expect(submit("bad")).rejects.toMatchObject({ code: "INVALID_TXID" });
    expect(await submit("REF-UNKNOWN-6")).toBe("not_found"); // not on Binance (yet): a corrected ID may still be entered
    expect(await submit("REF-TRAVEL-5")).toBe("confirming");
    await expect(submit("REF-OTHER-7")).rejects.toMatchObject({ code: "UNDER_REVIEW" }); // a transfer is already on its way
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("0");
  });

  it("a TxID not found yet is credited by the worker once it appears", async () => {
    const u = await makeUser();
    const d = await open(u);
    let rows: unknown[] = [];
    const b = binance(() => rows);
    expect(await submitDirectTxHash(db, u.actor, { depositId: d.id, txHash: hash(5) }, deps(b.fetchImpl))).toBe("not_found");
    rows = [rec({ id: "55", amount: "0.5", txId: hash(5) })];
    expect((await processDirectDeposits(db, deps(b.fetchImpl))).credited).toBe(1);
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("0.5");
  });

  it("expires nothing while Binance is unreachable", async () => {
    const u = await makeUser();
    const d = await open(u);
    const ok = binance(() => []);
    expect(await submitDirectTxHash(db, u.actor, { depositId: d.id, txHash: hash(6) }, deps(ok.fetchImpl))).toBe("not_found");
    const down = binance(() => [], 451);
    const late = new Date(Date.now() + 200 * 3600_000);
    expect(await processDirectDeposits(db, deps(down.fetchImpl, { now: late }))).toEqual({ checked: 1, credited: 0, expired: 0 });
    expect(await db.demoDeposit.findUniqueOrThrow({ where: { id: d.id } })).toMatchObject({ status: "PENDING", providerStatus: "exchange_error" });
    expect(await db.systemLog.count({ where: { message: "Binance deposit history unavailable" } })).toBe(1);
    expect(await processDirectDeposits(db, deps(ok.fetchImpl, { now: late }))).toMatchObject({ expired: 1 });
    expect((await db.demoDeposit.findUniqueOrThrow({ where: { id: d.id } })).status).toBe("REJECTED");
  });
});
