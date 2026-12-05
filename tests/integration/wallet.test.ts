import { beforeEach, describe, expect, it } from "vitest";
import { db, resetDb, makeUser, setSettingRaw, key } from "../helpers/db";
import { postLedgerEntry, verifyLedgerConsistency, getWallet, listLedger } from "@/server/services/ledger";
import { createDemoDeposit, confirmDeposit, rejectDeposit } from "@/server/services/deposits";
import { createDemoWithdrawal, approveWithdrawal, completeWithdrawal, rejectWithdrawal } from "@/server/services/withdrawals";
import { adjustBalance } from "@/server/services/admin-users";
import { dec } from "@/lib/money";

async function fund(userId: string, amount: string) {
  await db.$transaction((tx) => postLedgerEntry(tx, { userId, type: "DEMO_CREDIT", amount, idempotencyKey: key("fund") }));
}

describe("ledger core", () => {
  beforeEach(resetDb);

  it("creates an empty demo wallet per user", async () => {
    const u = await makeUser();
    const w = await getWallet(db, u.id);
    expect(w.currency).toBe("USDT");
    expect(w.availableBalance.toString()).toBe("0");
  });

  it("is idempotent per idempotencyKey", async () => {
    const u = await makeUser();
    const k = key();
    const a = await db.$transaction((tx) => postLedgerEntry(tx, { userId: u.id, type: "DEMO_CREDIT", amount: "10", idempotencyKey: k }));
    const b = await db.$transaction((tx) => postLedgerEntry(tx, { userId: u.id, type: "DEMO_CREDIT", amount: "10", idempotencyKey: k }));
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    expect(b.entry.id).toBe(a.entry.id);
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("10");
  });

  it("never lets a balance go negative (service + DB constraint)", async () => {
    const u = await makeUser();
    await fund(u.id, "5");
    await expect(
      db.$transaction((tx) => postLedgerEntry(tx, { userId: u.id, type: "PLAN_PURCHASE", amount: "-5.01", idempotencyKey: key() })),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_BALANCE" });
    // DB-level CHECK constraint as a last line of defence
    await expect(db.$executeRaw`UPDATE "virtual_wallets" SET "availableBalance" = -1 WHERE "userId" = ${u.id}`).rejects.toThrow();
  });

  it("rejects amounts with more than 8 decimals", async () => {
    const u = await makeUser();
    await expect(
      db.$transaction((tx) => postLedgerEntry(tx, { userId: u.id, type: "DEMO_CREDIT", amount: "0.123456789", idempotencyKey: key() })),
    ).rejects.toMatchObject({ code: "INVALID_AMOUNT" });
  });

  it("chains balanceBefore/balanceAfter and stays consistent", async () => {
    const u = await makeUser();
    for (const a of ["100", "-30.5", "0.00000001", "12.25"]) {
      await db.$transaction((tx) => postLedgerEntry(tx, { userId: u.id, type: a.startsWith("-") ? "PLAN_PURCHASE" : "DEMO_CREDIT", amount: a, idempotencyKey: key() }));
    }
    const { items } = await listLedger(db, u.id);
    expect(items).toHaveLength(4);
    expect(items[0].balanceAfter.toString()).toBe("81.75000001");
    expect(await verifyLedgerConsistency(db, u.id)).toEqual([]);
  });
});

describe("demo deposits", () => {
  beforeEach(resetDb);

  it("auto-confirms a simulated deposit and records it in the ledger", async () => {
    const u = await makeUser();
    const { deposit, duplicate } = await createDemoDeposit(db, u.actor, { amount: "250.50", method: "DEMO_CARD", idempotencyKey: key() });
    expect(duplicate).toBe(false);
    expect(deposit.status).toBe("CONFIRMED");
    expect(deposit.txId).toMatch(/^SIM-DEP-\d{8}-/);
    const w = await getWallet(db, u.id);
    expect(w.availableBalance.toString()).toBe("250.5");
    expect(w.totalDeposited.toString()).toBe("250.5");
    const entry = await db.ledgerEntry.findFirstOrThrow({ where: { userId: u.id, type: "DEPOSIT" } });
    expect(entry.txId).toBe(deposit.txId);
  });

  it("prevents duplicate deposits on double submission (same idempotency key, concurrently)", async () => {
    const u = await makeUser();
    const k = key();
    const results = await Promise.all(Array.from({ length: 5 }, () => createDemoDeposit(db, u.actor, { amount: "100", method: "DEMO_CARD", idempotencyKey: k })));
    expect(new Set(results.map((r) => r.deposit.id)).size).toBe(1);
    expect(await db.demoDeposit.count({ where: { userId: u.id } })).toBe(1);
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("100");
  });

  it("validates method, min, max and daily limit", async () => {
    const u = await makeUser();
    await expect(createDemoDeposit(db, u.actor, { amount: "100", method: "BITCOIN", idempotencyKey: key() })).rejects.toMatchObject({ code: "INVALID_METHOD" });
    await expect(createDemoDeposit(db, u.actor, { amount: "5", method: "DEMO_CARD", idempotencyKey: key() })).rejects.toMatchObject({ code: "AMOUNT_BELOW_MIN" });
    await expect(createDemoDeposit(db, u.actor, { amount: "10000.01", method: "DEMO_CARD", idempotencyKey: key() })).rejects.toMatchObject({ code: "AMOUNT_ABOVE_MAX" });
    await expect(createDemoDeposit(db, u.actor, { amount: "abc", method: "DEMO_CARD", idempotencyKey: key() })).rejects.toMatchObject({ code: "INVALID_AMOUNT" });
    await setSettingRaw("deposits.dailyLimit", "150.00");
    await createDemoDeposit(db, u.actor, { amount: "100", method: "DEMO_CARD", idempotencyKey: key() });
    await expect(createDemoDeposit(db, u.actor, { amount: "50.01", method: "DEMO_CARD", idempotencyKey: key() })).rejects.toMatchObject({ code: "DAILY_LIMIT_EXCEEDED" });
  });

  it("supports manual admin review: pending → confirmed (once) / rejected", async () => {
    await setSettingRaw("deposits.autoConfirm", false);
    const u = await makeUser();
    const admin = await makeUser({ role: "ADMIN" });
    const { deposit } = await createDemoDeposit(db, u.actor, { amount: "40", method: "DEMO_BANK_TRANSFER", idempotencyKey: key() });
    expect(deposit.status).toBe("PENDING");
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("0");

    await Promise.allSettled([confirmDeposit(db, admin.actor, deposit.id), confirmDeposit(db, admin.actor, deposit.id)]);
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("40");
    await expect(confirmDeposit(db, admin.actor, deposit.id)).rejects.toMatchObject({ code: "INVALID_STATUS" });

    const { deposit: d2 } = await createDemoDeposit(db, u.actor, { amount: "60", method: "DEMO_VOUCHER", idempotencyKey: key() });
    await rejectDeposit(db, admin.actor, d2.id, "demo rejection");
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("40");
    expect(await db.auditLog.count({ where: { action: { in: ["deposit.confirm", "deposit.reject"] } } })).toBe(2);
    expect(await verifyLedgerConsistency(db)).toEqual([]);
  });
});

describe("demo withdrawals", () => {
  beforeEach(resetDb);

  it("holds funds, then completes (simulation only)", async () => {
    const u = await makeUser();
    const admin = await makeUser({ role: "ADMIN" });
    await fund(u.id, "200");
    const { withdrawal } = await createDemoWithdrawal(db, u.actor, { amount: "75", method: "DEMO_BANK_ACCOUNT", idempotencyKey: key() });
    expect(withdrawal.status).toBe("PENDING");
    let w = await getWallet(db, u.id);
    expect(w.availableBalance.toString()).toBe("125");
    expect(w.lockedBalance.toString()).toBe("75");

    await expect(completeWithdrawal(db, admin.actor, withdrawal.id)).rejects.toMatchObject({ code: "INVALID_STATUS" });
    await approveWithdrawal(db, admin.actor, withdrawal.id);
    await completeWithdrawal(db, admin.actor, withdrawal.id);
    w = await getWallet(db, u.id);
    expect(w.availableBalance.toString()).toBe("125");
    expect(w.lockedBalance.toString()).toBe("0");
    expect(w.totalWithdrawn.toString()).toBe("75");
    expect((await db.demoWithdrawal.findUniqueOrThrow({ where: { id: withdrawal.id } })).status).toBe("COMPLETED");
    expect(await verifyLedgerConsistency(db, u.id)).toEqual([]);
  });

  it("refunds the held amount when rejected", async () => {
    const u = await makeUser();
    const admin = await makeUser({ role: "ADMIN" });
    await fund(u.id, "50");
    const { withdrawal } = await createDemoWithdrawal(db, u.actor, { amount: "50", method: "DEMO_INTERNAL_WALLET", idempotencyKey: key() });
    await rejectWithdrawal(db, admin.actor, withdrawal.id, "not allowed");
    const w = await getWallet(db, u.id);
    expect(w.availableBalance.toString()).toBe("50");
    expect(w.lockedBalance.toString()).toBe("0");
    await expect(rejectWithdrawal(db, admin.actor, withdrawal.id)).rejects.toMatchObject({ code: "INVALID_STATUS" });
    expect(await verifyLedgerConsistency(db, u.id)).toEqual([]);
  });

  it("refuses withdrawals above the available balance", async () => {
    const u = await makeUser();
    await fund(u.id, "20");
    await expect(createDemoWithdrawal(db, u.actor, { amount: "20.01", method: "DEMO_BANK_ACCOUNT", idempotencyKey: key() })).rejects.toMatchObject({ code: "INSUFFICIENT_BALANCE" });
  });

  it("prevents double spending under concurrent requests", async () => {
    const u = await makeUser();
    await fund(u.id, "100");
    const attempts = await Promise.allSettled(
      Array.from({ length: 10 }, () => createDemoWithdrawal(db, u.actor, { amount: "30", method: "DEMO_BANK_ACCOUNT", idempotencyKey: key() })),
    );
    const ok = attempts.filter((a) => a.status === "fulfilled").length;
    expect(ok).toBe(3); // 3 × 30 = 90 ≤ 100 < 120
    const w = await getWallet(db, u.id);
    expect(w.availableBalance.toString()).toBe("10");
    expect(w.lockedBalance.toString()).toBe("90");
    expect(await verifyLedgerConsistency(db, u.id)).toEqual([]);
  });
});

describe("admin balance adjustments", () => {
  beforeEach(resetDb);

  it("go through the ledger and the audit log", async () => {
    const u = await makeUser();
    const admin = await makeUser({ role: "ADMIN" });
    await adjustBalance(db, admin.actor, u.id, "12.5", "goodwill demo credit");
    await adjustBalance(db, admin.actor, u.id, "-2.5", "correction");
    await expect(adjustBalance(db, admin.actor, u.id, "-100", "too much")).rejects.toMatchObject({ code: "INSUFFICIENT_BALANCE" });
    await expect(adjustBalance(db, admin.actor, u.id, "5", "")).rejects.toMatchObject({ code: "REASON_REQUIRED" });
    expect(dec((await getWallet(db, u.id)).availableBalance).toFixed(2)).toBe("10.00");
    const audits = await db.auditLog.findMany({ where: { action: "wallet.adjust" } });
    expect(audits).toHaveLength(2);
    expect(audits[0].actorId).toBe(admin.id);
    expect(await verifyLedgerConsistency(db)).toEqual([]);
  });
});
