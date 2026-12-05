import { beforeEach, describe, expect, it } from "vitest";
import { db, resetDb, makeUser, setSettingRaw, key } from "../helpers/db";
import { postLedgerEntry, verifyLedgerConsistency, getWallet } from "@/server/services/ledger";
import { activatePlan, updatePlan } from "@/server/services/plans";
import { runSimulation, setSimulationPaused, pauseContract, resumeContract, getMiningOverview } from "@/server/services/simulation";
import { isoDate } from "@/lib/dates";

const T0 = new Date("2026-03-10T15:00:00Z"); // activation time (day D = 2026-03-10)
const at = (iso: string) => new Date(iso);

async function userWithContract(planSlug = "starter", balance = "1000") {
  const u = await makeUser();
  await db.$transaction((tx) => postLedgerEntry(tx, { userId: u.id, type: "DEMO_CREDIT", amount: balance, idempotencyKey: key() }));
  const plan = await db.miningPlan.findUniqueOrThrow({ where: { slug: planSlug } });
  const { contract } = await activatePlan(db, u.actor, { planId: plan.id, idempotencyKey: key() }, T0);
  return { u, plan, contract };
}

describe("plan activation", () => {
  beforeEach(resetDb);

  it("debits the virtual price and snapshots plan terms", async () => {
    const { u, contract } = await userWithContract();
    expect(contract.status).toBe("ACTIVE");
    expect(isoDate(contract.nextRewardDate)).toBe("2026-03-10");
    expect(contract.hashrateTh.toString()).toBe("10");
    const w = await getWallet(db, u.id);
    expect(w.availableBalance.toString()).toBe("970");
    expect(w.totalSpentOnPlans.toString()).toBe("30");
  });

  it("is idempotent and enforces balance and max active plans", async () => {
    const u = await makeUser();
    await db.$transaction((tx) => postLedgerEntry(tx, { userId: u.id, type: "DEMO_CREDIT", amount: "65", idempotencyKey: key() }));
    const plan = await db.miningPlan.findUniqueOrThrow({ where: { slug: "starter" } });
    const k = key();
    const [a, b] = await Promise.all([activatePlan(db, u.actor, { planId: plan.id, idempotencyKey: k }), activatePlan(db, u.actor, { planId: plan.id, idempotencyKey: k })]);
    expect(a.contract.id).toBe(b.contract.id);
    await activatePlan(db, u.actor, { planId: plan.id, idempotencyKey: key() });
    await expect(activatePlan(db, u.actor, { planId: plan.id, idempotencyKey: key() })).rejects.toMatchObject({ code: "INSUFFICIENT_BALANCE" });
    expect((await getWallet(db, u.id)).availableBalance.toString()).toBe("5");

    await setSettingRaw("plans.maxActivePerUser", 2);
    await db.$transaction((tx) => postLedgerEntry(tx, { userId: u.id, type: "DEMO_CREDIT", amount: "100", idempotencyKey: key() }));
    await expect(activatePlan(db, u.actor, { planId: plan.id, idempotencyKey: key() })).rejects.toMatchObject({ code: "MAX_ACTIVE_PLANS" });
  });

  it("refuses inactive plans", async () => {
    const u = await makeUser();
    const plan = await db.miningPlan.update({ where: { slug: "starter" }, data: { isActive: false } });
    await expect(activatePlan(db, u.actor, { planId: plan.id, idempotencyKey: key() })).rejects.toMatchObject({ code: "PLAN_UNAVAILABLE" });
  });
});

describe("simulation engine", () => {
  beforeEach(resetDb);

  it("credits nothing before the first UTC day closes", async () => {
    await userWithContract();
    const r = await runSimulation(db, { trigger: "TEST", now: at("2026-03-10T23:59:00Z") });
    expect(r.rewardsCreated).toBe(0);
  });

  it("credits each closed UTC day exactly once with the right amount (catch-up)", async () => {
    const { u, contract } = await userWithContract();
    const r = await runSimulation(db, { trigger: "TEST", now: at("2026-03-13T00:05:00Z") });
    expect(r.status).toBe("SUCCESS");
    expect(r.targetDate).toBe("2026-03-12");
    expect(r.rewardsCreated).toBe(3); // 10, 11, 12 March
    expect(r.totalAmount).toBe("1.65000000"); // 3 × 10 TH × 0.055

    const rewards = await db.simulatedReward.findMany({ where: { userMiningPlanId: contract.id }, orderBy: { rewardDate: "asc" } });
    expect(rewards.map((x) => isoDate(x.rewardDate))).toEqual(["2026-03-10", "2026-03-11", "2026-03-12"]);
    expect(rewards.every((x) => x.amount.toString() === "0.55")).toBe(true);

    const w = await getWallet(db, u.id);
    expect(w.availableBalance.toString()).toBe("971.65");
    expect(w.totalRewards.toString()).toBe("1.65");
    expect(await verifyLedgerConsistency(db, u.id)).toEqual([]);
  });

  it("never duplicates rewards when re-run", async () => {
    const { contract } = await userWithContract();
    const now = at("2026-03-13T00:05:00Z");
    await runSimulation(db, { trigger: "TEST", now });
    const again = await runSimulation(db, { trigger: "TEST", now });
    expect(again.rewardsCreated).toBe(0);
    expect(await db.simulatedReward.count({ where: { userMiningPlanId: contract.id } })).toBe(3);
  });

  it("never duplicates rewards with concurrent engine runs (multiple workers)", async () => {
    const contracts = await Promise.all([userWithContract(), userWithContract(), userWithContract("short")]);
    const now = at("2026-03-15T01:00:00Z");
    const runs = await Promise.all(Array.from({ length: 6 }, () => runSimulation(db, { trigger: "TEST", now })));
    expect(runs.every((r) => r.status === "SUCCESS")).toBe(true);
    const total = runs.reduce((s, r) => s + r.rewardsCreated, 0);
    // starter: 10..14 March = 5 days each (×2); short plan: 3 days total
    expect(total).toBe(5 + 5 + 3);
    expect(await db.simulatedReward.count()).toBe(13);
    expect(await db.ledgerEntry.count({ where: { type: "REWARD" } })).toBe(13);
    for (const c of contracts) expect(await verifyLedgerConsistency(db, c.u.id)).toEqual([]);
  });

  it("completes a contract after durationDays and stops rewarding", async () => {
    const { u, contract } = await userWithContract("short");
    await runSimulation(db, { trigger: "TEST", now: at("2026-04-30T00:10:00Z") });
    const c = await db.userMiningPlan.findUniqueOrThrow({ where: { id: contract.id } });
    expect(c.status).toBe("COMPLETED");
    expect(c.daysCredited).toBe(3);
    expect(c.totalRewarded.toString()).toBe("9"); // 3 × 50 × 0.06
    expect(await db.notification.count({ where: { userId: u.id, key: "notif.planCompleted" } })).toBe(1);
    const again = await runSimulation(db, { trigger: "TEST", now: at("2026-05-30T00:10:00Z") });
    expect(again.rewardsCreated).toBe(0);
  });

  it("applies the configurable reward multiplier and stores it for audit", async () => {
    await userWithContract();
    await setSettingRaw("simulation.rewardMultiplier", "1.5000");
    await runSimulation(db, { trigger: "TEST", now: at("2026-03-11T00:01:00Z") });
    const r = await db.simulatedReward.findFirstOrThrow();
    expect(r.amount.toString()).toBe("0.825");
    expect(r.multiplier.toString()).toBe("1.5");
  });

  it("global pause skips runs; resume skips paused days and extends the contract", async () => {
    const { u, contract } = await userWithContract("short");
    const admin = await makeUser({ role: "ADMIN" });
    // pause on 11 March 10:00 → day 10 is credited first
    await setSimulationPaused(db, true, admin.actor, at("2026-03-11T10:00:00Z"));
    expect(await db.simulatedReward.count()).toBe(1);
    const skipped = await runSimulation(db, { trigger: "TEST", now: at("2026-03-14T00:05:00Z") });
    expect(skipped.status).toBe("SKIPPED");
    expect(await db.simulatedReward.count()).toBe(1);

    // resume on 14 March: 11, 12, 13 March are skipped
    await setSimulationPaused(db, false, admin.actor, at("2026-03-14T08:00:00Z"));
    await runSimulation(db, { trigger: "TEST", now: at("2026-03-20T00:05:00Z") });
    const rewards = await db.simulatedReward.findMany({ where: { userMiningPlanId: contract.id }, orderBy: { rewardDate: "asc" } });
    expect(rewards.map((x) => isoDate(x.rewardDate))).toEqual(["2026-03-10", "2026-03-14", "2026-03-15"]);
    expect((await db.userMiningPlan.findUniqueOrThrow({ where: { id: contract.id } })).status).toBe("COMPLETED");
    expect(await db.auditLog.count({ where: { action: "setting.update", entityId: "simulation.paused" } })).toBe(2);
    expect(await verifyLedgerConsistency(db, u.id)).toEqual([]);
  });

  it("per-contract pause / resume by an administrator", async () => {
    const { contract } = await userWithContract();
    const admin = await makeUser({ role: "ADMIN" });
    await pauseContract(db, admin.actor, contract.id, at("2026-03-12T12:00:00Z"));
    expect(await db.simulatedReward.count()).toBe(2); // 10 & 11 credited before pausing
    await runSimulation(db, { trigger: "TEST", now: at("2026-03-16T00:05:00Z") });
    expect(await db.simulatedReward.count()).toBe(2);
    await resumeContract(db, admin.actor, contract.id, at("2026-03-16T09:00:00Z"));
    await runSimulation(db, { trigger: "TEST", now: at("2026-03-18T00:05:00Z") });
    const days = (await db.simulatedReward.findMany({ orderBy: { rewardDate: "asc" } })).map((r) => isoDate(r.rewardDate));
    expect(days).toEqual(["2026-03-10", "2026-03-11", "2026-03-16", "2026-03-17"]);
  });

  it("editing a catalogue plan does not change existing contracts", async () => {
    const { contract, plan } = await userWithContract();
    const admin = await makeUser({ role: "ADMIN" });
    await updatePlan(db, admin.actor, plan.id, {
      slug: "starter", name: "Starter", hashrateTh: "20", durationDays: 30, priceUsdt: "30", dailyRewardPerTh: "0.1",
    });
    await runSimulation(db, { trigger: "TEST", now: at("2026-03-11T00:05:00Z") });
    const r = await db.simulatedReward.findFirstOrThrow({ where: { userMiningPlanId: contract.id } });
    expect(r.amount.toString()).toBe("0.55");
    const audit = await db.auditLog.findFirstOrThrow({ where: { action: "plan.update" } });
    expect((audit.before as { hashrateTh: string }).hashrateTh).toBe("10");
  });

  it("records every run and exposes a mining overview", async () => {
    const { u } = await userWithContract();
    await runSimulation(db, { trigger: "TEST", now: at("2026-03-12T00:05:00Z") });
    expect(await db.simulationRun.count()).toBe(1);
    const ov = await getMiningOverview(db, u.id, at("2026-03-12T12:00:00Z"));
    expect(ov.status).toBe("RUNNING");
    expect(ov.hashrateTh).toBe("10.0000");
    expect(ov.dailyReward).toBe("0.55000000");
    expect(ov.accumulated).toBe("1.10000000");
    expect(ov.accruingToday).toBe("0.27500000"); // half of the day elapsed — display only
  });
});
