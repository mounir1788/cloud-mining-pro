import { beforeEach, describe, expect, it } from "vitest";
import { db, resetDb, makeUser, setSettingRaw, key } from "../helpers/db";
import { registerUser } from "@/server/services/auth";
import { activatePlan, grantWelcomeBonus, listPublicPlans, updatePlan, WELCOME_CONTRACT_KEY, WELCOME_PLAN_SLUG } from "@/server/services/plans";
import { getWallet, postLedgerEntry, verifyLedgerConsistency } from "@/server/services/ledger";
import { runSimulation } from "@/server/services/simulation";
import { isoDate, utcDay } from "@/lib/dates";

const reg = (email: string) => ({ fullName: "Welcome Tester", email, password: "Sup3r-Secret-Pass", locale: "en", acceptTerms: true });
const admin = { id: "admin-test", email: "admin@test.local" };

describe("welcome hashrate bonus", () => {
  beforeEach(resetDb);

  it("gives every new account one free, small contract without touching the balance", async () => {
    const user = await registerUser(db, reg("new1@example.com"), { ip: "10.0.0.1" });
    const contracts = await db.userMiningPlan.findMany({ where: { userId: user.id } });
    expect(contracts).toHaveLength(1);
    const c = contracts[0];
    expect(c.idempotencyKey).toBe(WELCOME_CONTRACT_KEY);
    expect(c.status).toBe("ACTIVE");
    expect(c.hashrateTh.toString()).toBe("0.5");
    expect(c.durationDays).toBe(30);
    expect(c.priceUsdt.toString()).toBe("0");
    expect(c.ledgerEntryId).toBeNull();
    expect(isoDate(c.nextRewardDate)).toBe(isoDate(utcDay(new Date())));

    const w = await getWallet(db, user.id);
    expect(w.availableBalance.toString()).toBe("500"); // starter credit only, the gift costs nothing
    expect(w.totalSpentOnPlans.toString()).toBe("0");
    const notes = await db.notification.findMany({ where: { userId: user.id } });
    expect(notes.map((n) => n.key)).toContain("notif.welcomeBonus");
  });

  it("can be switched off by an administrator", async () => {
    await setSettingRaw("plans.welcomeBonusEnabled", false);
    const user = await registerUser(db, reg("new2@example.com"), { ip: "10.0.0.2" });
    expect(await db.userMiningPlan.count({ where: { userId: user.id } })).toBe(0);
  });

  it("is granted only once per account", async () => {
    const u = await makeUser();
    const a = await grantWelcomeBonus(db, u.id);
    const b = await grantWelcomeBonus(db, u.id);
    expect(a?.id).toBe(b?.id);
    expect(await db.userMiningPlan.count({ where: { userId: u.id } })).toBe(1);
  });

  it("is never listed nor sold, even if an administrator tries to activate or price it", async () => {
    const plan = await db.miningPlan.findUniqueOrThrow({ where: { slug: WELCOME_PLAN_SLUG } });
    const updated = await updatePlan(db, admin, plan.id, {
      slug: "renamed", name: "Welcome Bonus", hashrateTh: "1", durationDays: 15, priceUsdt: "50", dailyRewardPerTh: "0.05", isActive: true, isFeatured: true,
    });
    expect(updated).toMatchObject({ slug: WELCOME_PLAN_SLUG, isActive: false, isFeatured: false, durationDays: 15 });
    expect(updated.priceUsdt.toString()).toBe("0");
    expect((await listPublicPlans(db)).map((p) => p.slug)).not.toContain(WELCOME_PLAN_SLUG);

    const u = await makeUser();
    await expect(activatePlan(db, u.actor, { planId: plan.id, idempotencyKey: key() })).rejects.toMatchObject({ code: "PLAN_UNAVAILABLE" });
  });

  it("does not count towards the limit of purchased plans", async () => {
    await setSettingRaw("plans.maxActivePerUser", 1);
    const u = await makeUser();
    await grantWelcomeBonus(db, u.id);
    await db.$transaction((tx) => postLedgerEntry(tx, { userId: u.id, type: "DEMO_CREDIT", amount: "100", idempotencyKey: key() }));
    const starter = await db.miningPlan.findUniqueOrThrow({ where: { slug: "starter" } });
    await expect(activatePlan(db, u.actor, { planId: starter.id, idempotencyKey: key() })).resolves.toMatchObject({ duplicate: false });
  });

  it("earns small simulated daily rewards through the engine, exactly once per day", async () => {
    const u = await makeUser();
    const t0 = new Date("2026-05-01T09:00:00Z");
    await grantWelcomeBonus(db, u.id, t0);
    const nextDay = new Date("2026-05-02T00:10:00Z");
    await runSimulation(db, { trigger: "SCHEDULER", now: nextDay });
    await runSimulation(db, { trigger: "SCHEDULER", now: nextDay });
    const rewards = await db.simulatedReward.findMany({ where: { userId: u.id } });
    expect(rewards).toHaveLength(1);
    expect(rewards[0].amount.toString()).toBe("0.0275"); // 0.5 TH/s × 0.055 USDT/TH
    const w = await getWallet(db, u.id);
    expect(w.availableBalance.toString()).toBe("0.0275");
    expect(await verifyLedgerConsistency(db, u.id)).toEqual([]);
  });
});
