import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const IPN_SECRET = "live-test-ipn-secret";
vi.hoisted(() => {
  process.env.PLATFORM_MODE = "live";
  process.env.NOWPAYMENTS_API_KEY = "live-test-api-key";
  process.env.NOWPAYMENTS_IPN_SECRET = "live-test-ipn-secret";
});

import { db, resetDb, makeUser, setSettingRaw, key } from "../helpers/db";
import { registerUser } from "@/server/services/auth";
import { activatePlan, listPublicPlans } from "@/server/services/plans";
import { getWallet, postLedgerEntry, verifyLedgerConsistency } from "@/server/services/ledger";
import { runSimulation, setSimulationPaused } from "@/server/services/simulation";
import { deletePoolEarning, recordPoolEarning } from "@/server/services/pool-earnings";
import { applyGatewayNotification, createDemoDeposit, createGatewayDeposit } from "@/server/services/deposits";
import { approveWithdrawal, completeWithdrawal, createDemoWithdrawal } from "@/server/services/withdrawals";
import { liveDatabaseProblems } from "@/server/services/live-guard";
import { signIpn } from "@/server/integrations/nowpayments";
import { POST as ipnRoute } from "@/app/api/payments/nowpayments/route";
import { addDaysUTC, isoDate, utcDay } from "@/lib/dates";
import { dec } from "@/lib/money";

const D0 = utcDay(new Date("2026-11-10T08:00:00Z"));
const D1 = addDaysUTC(D0, 1);
const at = (d: Date, h = 12) => new Date(d.getTime() + h * 3600_000);
const CFG = { apiKey: "live-test-api-key", ipnSecret: IPN_SECRET, apiUrl: "https://api.nowpayments.io/v1", priceCurrency: "usd" };
const BEP20 = `0x${"d4".repeat(20)}`; // format-valid placeholder used only in tests

async function admin() {
  const a = await makeUser({ role: "ADMIN" });
  return a.actor;
}
async function fundedUser(amount = "1000") {
  const u = await makeUser();
  await db.$transaction((tx) => postLedgerEntry(tx, { userId: u.id, type: "DEPOSIT", amount, idempotencyKey: `fund:${u.id}` }));
  return u;
}
const plan = (slug: string) => db.miningPlan.findUniqueOrThrow({ where: { slug } });
/** Records an older farm day earning `perTh` USDT per TH/s (100 TH/s pool), so sales are covered. */
async function coverFarm(perTh = "1") {
  const a = await admin();
  const day = addDaysUTC(D0, -5);
  await recordPoolEarning(db, a, { day: isoDate(day), btcAmount: dec(perTh).div(1000).toString(), btcUsdtRate: "100000", poolHashrateTh: "100" }, at(addDaysUTC(day, 1)));
}

describe("live mode", () => {
  beforeAll(() => { process.env.PLATFORM_MODE = "live"; });
  afterAll(() => { delete process.env.PLATFORM_MODE; });
  beforeEach(resetDb);

  it("registration gives no starter credit, and the welcome gift only while capacity and coverage remain", async () => {
    const reg = (email: string) => ({ fullName: "Live User", email, password: "Sup3r-Secret-Pass", locale: "en", acceptTerms: true });
    const u1 = await registerUser(db, reg("live1@example.com"), { ip: "10.1.0.1" });
    expect((await getWallet(db, u1.id)).availableBalance.toString()).toBe("0");
    expect(await db.ledgerEntry.count({ where: { userId: u1.id } })).toBe(0);
    expect(await db.userMiningPlan.count({ where: { userId: u1.id } })).toBe(0); // capacity 0
    await setSettingRaw("live.farmCapacityTh", "1");
    const u2 = await registerUser(db, reg("live2@example.com"), { ip: "10.1.0.2" });
    expect(await db.userMiningPlan.count({ where: { userId: u2.id } })).toBe(0); // no farm day recorded yet
    await coverFarm();
    const u3 = await registerUser(db, reg("live3@example.com"), { ip: "10.1.0.3" });
    expect(await db.userMiningPlan.count({ where: { userId: u3.id } })).toBe(1);
  });

  it("never sells more hashrate than the farm capacity, even under concurrency", async () => {
    await setSettingRaw("live.farmCapacityTh", "60");
    await coverFarm();
    const u = await fundedUser();
    await activatePlan(db, u.actor, { planId: (await plan("starter")).id, idempotencyKey: key() }); // 10
    await activatePlan(db, u.actor, { planId: (await plan("short")).id, idempotencyKey: key() }); // 50
    await expect(activatePlan(db, u.actor, { planId: (await plan("starter")).id, idempotencyKey: key() })).rejects.toMatchObject({ code: "SOLD_OUT" });

    await resetDb();
    await setSettingRaw("live.farmCapacityTh", "10");
    await coverFarm();
    const buyers = await Promise.all([fundedUser(), fundedUser(), fundedUser()]);
    const starter = await plan("starter");
    const results = await Promise.allSettled(buyers.map((b) => activatePlan(db, b.actor, { planId: starter.id, idempotencyKey: key() })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.userMiningPlan.count()).toBe(1);
  });

  it("a plan closed to sales stays visible but cannot be bought", async () => {
    await setSettingRaw("live.farmCapacityTh", "1000");
    await coverFarm();
    const u = await fundedUser();
    const short = await plan("short");
    await db.miningPlan.update({ where: { id: short.id }, data: { salesOpen: false } });
    await expect(activatePlan(db, u.actor, { planId: short.id, idempotencyKey: key() })).rejects.toMatchObject({ code: "PLAN_UNAVAILABLE" });
    expect((await listPublicPlans(db)).map((p) => p.slug)).toContain("short");
    expect(await db.userMiningPlan.count({ where: { userId: u.id } })).toBe(0);
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("1000");
  });

  it("credits nothing until the day's farm result is recorded, then pays each contract its fixed rate — once", async () => {
    const a = await admin();
    await setSettingRaw("live.farmCapacityTh", "100");
    await setSettingRaw("live.maintenanceFeePercent", "10.00");
    await coverFarm();
    const u1 = await fundedUser();
    const u2 = await fundedUser();
    await activatePlan(db, u1.actor, { planId: (await plan("starter")).id, idempotencyKey: key() }, at(D0)); // 10 TH × 0.055
    await activatePlan(db, u2.actor, { planId: (await plan("short")).id, idempotencyKey: key() }, at(D0)); // 50 TH × 0.06

    const before = await runSimulation(db, { trigger: "TEST", now: at(D1) });
    expect(before.rewardsCreated).toBe(0);
    expect(await db.simulatedReward.count()).toBe(0);

    await expect(recordPoolEarning(db, a, { day: isoDate(D1), btcAmount: "0.001", btcUsdtRate: "90000", poolHashrateTh: "100" }, at(D1))).rejects.toMatchObject({ code: "DAY_NOT_CLOSED" });
    // Farm figure: 0.0015 BTC × 90 000 = 135 USDT, −10 % = 121.5; ÷ max(100 pool, 60 entitled) = 1.215 / TH
    const row = await recordPoolEarning(db, a, { day: isoDate(D0), btcAmount: "0.0015", btcUsdtRate: "90000", poolHashrateTh: "100" }, at(D1));
    expect(row.netUsdt.toString()).toBe("121.5");
    expect(row.soldHashrateTh.toString()).toBe("60");
    expect(row.perThUsdt.toString()).toBe("1.215");
    await expect(recordPoolEarning(db, a, { day: isoDate(D0), btcAmount: "1", btcUsdtRate: "1", poolHashrateTh: "1" }, at(D1))).rejects.toMatchObject({ code: "EARNINGS_EXIST" });

    const run = await runSimulation(db, { trigger: "TEST", now: at(D1) });
    expect(run.rewardsCreated).toBe(2);
    expect(run.totalAmount).toBe("3.55000000"); // fixed: 10 × 0.055 + 50 × 0.06
    const again = await runSimulation(db, { trigger: "TEST", now: at(D1) });
    expect(again.rewardsCreated).toBe(0);
    expect((await getWallet(db, u1.id)).totalRewards.toString()).toBe("0.55");
    expect((await getWallet(db, u2.id)).totalRewards.toString()).toBe("3");
    expect(await verifyLedgerConsistency(db)).toEqual([]);
    await expect(deletePoolEarning(db, a, row.id)).rejects.toMatchObject({ code: "EARNINGS_DISTRIBUTED" });
    expect(await liveDatabaseProblems(db)).toEqual([]);
  });

  it("keeps paying the fixed rate on a weak day, but stops selling when recent earnings do not cover it", async () => {
    const a = await admin();
    await setSettingRaw("live.farmCapacityTh", "1000");
    const u = await fundedUser();
    await expect(activatePlan(db, u.actor, { planId: (await plan("short")).id, idempotencyKey: key() }, at(D0))).rejects.toMatchObject({ code: "NOT_COVERED" }); // nothing recorded
    await coverFarm("0.06"); // exactly the plan's fixed rate → covered
    const { contract } = await activatePlan(db, u.actor, { planId: (await plan("short")).id, idempotencyKey: key() }, at(D0)); // 50 TH × 0.06
    // A weak day: 0.00001 BTC × 100 000 = 1 USDT for the farm (less than the 3 USDT owed).
    await recordPoolEarning(db, a, { day: isoDate(D0), btcAmount: "0.00001", btcUsdtRate: "100000", poolHashrateTh: "100" }, at(D1)); // 0.01 / TH
    const run = await runSimulation(db, { trigger: "TEST", now: at(D1) });
    expect(run.totalAmount).toBe("3.00000000"); // the contract's fixed payout is honoured
    expect((await db.userMiningPlan.findUniqueOrThrow({ where: { id: contract.id } })).daysCredited).toBe(1);
    // 7-day average is now (0.06 + 0.01) / 2 = 0.035 < 0.06 → new sales stop.
    await expect(activatePlan(db, u.actor, { planId: (await plan("short")).id, idempotencyKey: key() }, at(D1))).rejects.toMatchObject({ code: "NOT_COVERED" });
  });

  it("holding payouts never skips a day in live mode", async () => {
    const a = await admin();
    await setSettingRaw("live.farmCapacityTh", "100");
    await coverFarm();
    const u = await fundedUser();
    const { contract } = await activatePlan(db, u.actor, { planId: (await plan("starter")).id, idempotencyKey: key() }, at(D0));
    await setSimulationPaused(db, true, a, at(D1));
    await setSimulationPaused(db, false, a, at(addDaysUTC(D1, 3)));
    const c = await db.userMiningPlan.findUniqueOrThrow({ where: { id: contract.id } });
    expect(isoDate(c.nextRewardDate)).toBe(isoDate(D0));
  });

  it("deposits only through the gateway and credits once on a signed 'finished' notification", async () => {
    const u = await makeUser();
    await expect(createDemoDeposit(db, u.actor, { amount: "100", method: "DEMO_CARD", idempotencyKey: key() })).rejects.toMatchObject({ code: "INVALID_METHOD" });
    await expect(createGatewayDeposit(db, u.actor, { amount: "100", idempotencyKey: key() }, { config: null })).rejects.toMatchObject({ code: "GATEWAY_NOT_CONFIGURED" });

    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 99, invoice_url: "https://nowpayments.io/payment/?iid=99" }), { status: 200 }));
    const idem = key();
    const d = await createGatewayDeposit(db, u.actor, { amount: "150", idempotencyKey: idem }, { config: CFG, fetchImpl: fetchMock as unknown as typeof fetch, appUrl: "https://mine.example" });
    expect(d.status).toBe("PENDING");
    expect(d.paymentUrl).toBe("https://nowpayments.io/payment/?iid=99");
    const again = await createGatewayDeposit(db, u.actor, { amount: "150", idempotencyKey: idem }, { config: CFG, fetchImpl: fetchMock as unknown as typeof fetch, appUrl: "https://mine.example" });
    expect(again.id).toBe(d.id);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("0");

    const payload = { payment_id: 123456, payment_status: "finished", order_id: d.id, price_amount: 150, price_currency: "usd", pay_currency: "usdttrc20", actually_paid: 150.2 };
    expect(await applyGatewayNotification(db, { ...payload, price_amount: 15 }, CFG)).toBe("mismatch");
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("0");

    const results = await Promise.all([applyGatewayNotification(db, payload, CFG), applyGatewayNotification(db, payload, CFG), applyGatewayNotification(db, payload, CFG)]);
    expect(results.filter((r) => r === "credited")).toHaveLength(1);
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("150");
    const stored = await db.demoDeposit.findUniqueOrThrow({ where: { id: d.id } });
    expect(stored).toMatchObject({ status: "CONFIRMED", providerPaymentId: "123456", providerStatus: "finished" });
    expect(await verifyLedgerConsistency(db)).toEqual([]);
  });

  it("the IPN endpoint rejects bad signatures and applies valid ones", async () => {
    const u = await makeUser();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 7, invoice_url: "https://nowpayments.io/payment/?iid=7" }), { status: 200 }));
    const d = await createGatewayDeposit(db, u.actor, { amount: "40", idempotencyKey: key() }, { config: CFG, fetchImpl: fetchMock as unknown as typeof fetch, appUrl: "https://mine.example" });
    const body = { order_id: d.id, payment_id: 77, payment_status: "finished", price_amount: 40, price_currency: "usd" };
    const req = (sig: string) => new Request("https://mine.example/api/payments/nowpayments", { method: "POST", headers: { "x-nowpayments-sig": sig, "content-type": "application/json" }, body: JSON.stringify(body) });

    expect((await ipnRoute(req("deadbeef"))).status).toBe(401);
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("0");
    const ok = await ipnRoute(req(signIpn(body, IPN_SECRET)));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true, outcome: "credited" });
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("40");
  });

  it("a failed or expired payment rejects the pending deposit without credit", async () => {
    const u = await makeUser();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 8, invoice_url: "https://nowpayments.io/payment/?iid=8" }), { status: 200 }));
    const d = await createGatewayDeposit(db, u.actor, { amount: "40", idempotencyKey: key() }, { config: CFG, fetchImpl: fetchMock as unknown as typeof fetch, appUrl: "https://mine.example" });
    expect(await applyGatewayNotification(db, { order_id: d.id, payment_status: "expired" }, CFG)).toBe("rejected");
    expect(await applyGatewayNotification(db, { order_id: d.id, payment_status: "finished", price_amount: 40, price_currency: "usd" }, CFG)).toBe("review");
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("0");
  });

  it("withdrawals need a valid address and are completed only with the real transfer reference", async () => {
    const a = await admin();
    const u = await fundedUser("100");
    const base = { amount: "30", idempotencyKey: key() };
    await expect(createDemoWithdrawal(db, u.actor, { ...base, method: "DEMO_BANK_ACCOUNT" })).rejects.toMatchObject({ code: "INVALID_METHOD" });
    await expect(createDemoWithdrawal(db, u.actor, { ...base, method: "CRYPTO_ADDRESS", network: "BTC", address: BEP20 })).rejects.toMatchObject({ code: "INVALID_NETWORK" });
    await expect(createDemoWithdrawal(db, u.actor, { ...base, method: "CRYPTO_ADDRESS", network: "USDT_TRC20", address: BEP20 })).rejects.toMatchObject({ code: "INVALID_NETWORK" });
    await expect(createDemoWithdrawal(db, u.actor, { ...base, method: "CRYPTO_ADDRESS", network: "USDT_BEP20", address: "0x123" })).rejects.toMatchObject({ code: "INVALID_ADDRESS" });
    const { withdrawal } = await createDemoWithdrawal(db, u.actor, { ...base, method: "CRYPTO_ADDRESS", network: "USDT_BEP20", address: ` ${BEP20} ` });
    expect(withdrawal).toMatchObject({ payoutNetwork: "USDT_BEP20", payoutAddress: BEP20, status: "PENDING" });
    await approveWithdrawal(db, a as { id: string }, withdrawal.id);
    await expect(completeWithdrawal(db, a as { id: string }, withdrawal.id, undefined, undefined, { binance: null })).rejects.toMatchObject({ code: "REFERENCE_REQUIRED" });
    const ref = "a".repeat(64);
    const done = await completeWithdrawal(db, a as { id: string }, withdrawal.id, undefined, ref, { binance: null });
    expect(done).toMatchObject({ status: "COMPLETED", payoutReference: ref });
    const w = await getWallet(db, u.id);
    expect(w.availableBalance.toString()).toBe("70");
    expect(w.lockedBalance.toString()).toBe("0");
  });

  it("refuses to run on a database that contains simulation data", async () => {
    const u = await makeUser();
    expect(await liveDatabaseProblems(db)).toEqual([]);
    await db.$transaction((tx) => postLedgerEntry(tx, { userId: u.id, type: "DEMO_CREDIT", amount: "500", idempotencyKey: `demo:${u.id}` }));
    expect((await liveDatabaseProblems(db)).join()).toMatch(/demo starter credit/);
  });
});

describe("live-mode e-mails", () => {
  it("carry no demo or simulation wording in any language", async () => {
    const { renderEmail } = await import("@/server/services/email");
    const prev = process.env.PLATFORM_MODE;
    process.env.PLATFORM_MODE = "live";
    try {
      for (const loc of ["en", "ar", "fr"]) for (const tpl of ["verify", "reset"] as const) {
        const m = renderEmail(tpl, loc, { name: "A", link: "https://example.test/x" });
        expect(`${m.subject}\n${m.text}`).not.toMatch(/demo|démo|simul|virtuel|تجريبي|محاكا|افتراضي/i);
        expect(m.text).toContain("https://example.test/x");
      }
    } finally {
      process.env.PLATFORM_MODE = prev;
    }
  });
});
