import { z } from "zod";
import type { Db, DbOrTx, Tx } from "@/lib/db";
import { isUniqueViolation } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { computeDailyReward, dec, toDb } from "@/lib/money";
import { utcDay, isoDate } from "@/lib/dates";
import { lockWallet, postLedgerEntry } from "./ledger";
import { getSettings } from "./settings";
import { writeAudit, type Actor } from "./audit";
import { notify } from "./notifications";
import { isLiveMode } from "@/lib/mode";
import { assertCapacity, isRateCovered } from "./pool-earnings";

/**
 * Catalogue entry used for the free welcome contract granted at registration.
 * It is never listed nor purchasable; administrators edit its hashrate, duration
 * and rate in Admin → Plans and switch it on/off with `plans.welcomeBonusEnabled`.
 */
export const WELCOME_PLAN_SLUG = "welcome-bonus";
export const WELCOME_CONTRACT_KEY = "welcome-bonus";

export async function listPublicPlans(db: DbOrTx) {
  return db.miningPlan.findMany({
    where: { isActive: true, slug: { not: WELCOME_PLAN_SLUG } },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
}

/** The welcome plan keeps its slug, stays free and is never offered for sale. */
function normalizeWelcomePlan(data: PlanInput): PlanInput {
  if (data.slug !== WELCOME_PLAN_SLUG) return data;
  return { ...data, isActive: false, isFeatured: false, priceUsdt: "0" };
}

export async function listAllPlans(db: DbOrTx) {
  return db.miningPlan.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: { _count: { select: { contracts: true } } },
  });
}

const dec8 = z.string().trim().regex(/^\d{1,12}(\.\d{1,8})?$/, "invalid decimal");
export const planInputSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/),
  name: z.string().trim().min(2).max(60),
  descriptionEn: z.string().trim().max(500).default(""),
  descriptionAr: z.string().trim().max(500).default(""),
  descriptionFr: z.string().trim().max(500).default(""),
  hashrateTh: z.string().trim().regex(/^\d{1,10}(\.\d{1,4})?$/).refine((s) => Number(s) > 0, "must be > 0"),
  durationDays: z.coerce.number().int().min(1).max(3650),
  priceUsdt: dec8,
  dailyRewardPerTh: dec8,
  isActive: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  salesOpen: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
});
export type PlanInput = z.infer<typeof planInputSchema>;

export async function createPlan(db: Db, admin: Actor, input: unknown) {
  const data = normalizeWelcomePlan(planInputSchema.parse(input));
  try {
    const plan = await db.miningPlan.create({ data });
    await writeAudit(db, admin, { action: "plan.create", entityType: "mining_plan", entityId: plan.id, after: data });
    return plan;
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError("SLUG_TAKEN");
    throw e;
  }
}

/** Catalogue edits only affect future activations: contracts keep a snapshot of their terms. */
export async function updatePlan(db: Db, admin: Actor, id: string, input: unknown) {
  const parsed = planInputSchema.parse(input);
  const before = await db.miningPlan.findUnique({ where: { id } });
  if (!before) throw new AppError("NOT_FOUND");
  const data = normalizeWelcomePlan(before.slug === WELCOME_PLAN_SLUG ? { ...parsed, slug: WELCOME_PLAN_SLUG } : parsed);
  try {
    const plan = await db.miningPlan.update({ where: { id }, data });
    await writeAudit(db, admin, { action: "plan.update", entityType: "mining_plan", entityId: id, before, after: plan });
    return plan;
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError("SLUG_TAKEN");
    throw e;
  }
}

/**
 * Activates a SIMULATED mining contract paid with the demo balance.
 * Idempotent per (user, idempotencyKey).
 */
export async function activatePlan(
  db: Db,
  actor: Actor & { id: string },
  input: { planId: string; idempotencyKey: string },
  now: Date = new Date(),
) {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(input.idempotencyKey)) throw new AppError("INVALID_REQUEST");
  const settings = await getSettings(db);
  try {
    return await db.$transaction(async (tx) => {
      await lockWallet(tx, actor.id);
      const existing = await tx.userMiningPlan.findUnique({
        where: { userId_idempotencyKey: { userId: actor.id, idempotencyKey: input.idempotencyKey } },
      });
      if (existing) return { contract: existing, duplicate: true };

      const plan = await tx.miningPlan.findUnique({ where: { id: input.planId } });
      if (!plan || !plan.isActive || !plan.salesOpen || plan.slug === WELCOME_PLAN_SLUG) throw new AppError("PLAN_UNAVAILABLE");

      // The free welcome contract does not count towards the limit of purchased plans.
      const active = await tx.userMiningPlan.count({
        where: { userId: actor.id, status: { in: ["ACTIVE", "PAUSED"] }, idempotencyKey: { not: WELCOME_CONTRACT_KEY } },
      });
      if (active >= settings["plans.maxActivePerUser"]) {
        throw new AppError("MAX_ACTIVE_PLANS", undefined, { max: settings["plans.maxActivePerUser"] });
      }
      // Live mode: never sell more hashrate than the farm really has, and never promise a fixed
      // payout the farm's actual recent earnings do not cover.
      if (isLiveMode()) {
        if (!(await isRateCovered(tx, plan.dailyRewardPerTh.toString()))) throw new AppError("NOT_COVERED");
        if (!(await assertCapacity(tx, plan.hashrateTh.toString()))) throw new AppError("SOLD_OUT");
      }

      const contract = await tx.userMiningPlan.create({
        data: {
          userId: actor.id,
          planId: plan.id,
          planName: plan.name,
          hashrateTh: plan.hashrateTh,
          durationDays: plan.durationDays,
          priceUsdt: plan.priceUsdt,
          dailyRewardPerTh: plan.dailyRewardPerTh,
          activatedAt: now,
          nextRewardDate: utcDay(now),
          idempotencyKey: input.idempotencyKey,
        },
      });
      const { entry } = await postLedgerEntry(tx, {
        userId: actor.id,
        type: "PLAN_PURCHASE",
        amount: dec(plan.priceUsdt).neg(),
        idempotencyKey: `contract:${contract.id}:purchase`,
        referenceType: "user_mining_plan",
        referenceId: contract.id,
        description: isLiveMode() ? `Hashrate contract: ${plan.name}` : `Simulated plan activation: ${plan.name}`,
        at: now,
      });
      const updated = await tx.userMiningPlan.update({ where: { id: contract.id }, data: { ledgerEntryId: entry.id } });
      await notify(tx, actor.id, "notif.planActivated", { plan: plan.name, hashrate: plan.hashrateTh.toString() });
      await writeAudit(tx, actor, {
        action: "plan.activate",
        entityType: "user_mining_plan",
        entityId: contract.id,
        after: { plan: plan.slug, price: toDb(plan.priceUsdt), startDate: isoDate(now) },
      });
      return { contract: updated, duplicate: false };
    });
  } catch (e) {
    if (isUniqueViolation(e)) {
      const contract = await db.userMiningPlan.findUnique({
        where: { userId_idempotencyKey: { userId: actor.id, idempotencyKey: input.idempotencyKey } },
      });
      if (contract) return { contract, duplicate: true };
    }
    throw e;
  }
}

/**
 * Grants the free welcome contract (small simulated hashrate, no price, no ledger
 * movement) to a newly registered user. Idempotent: one welcome contract per user.
 * Returns null when the welcome plan does not exist.
 */
export async function grantWelcomeBonus(tx: DbOrTx, userId: string, now: Date = new Date()) {
  const plan = await tx.miningPlan.findUnique({ where: { slug: WELCOME_PLAN_SLUG } });
  if (!plan) return null;
  const existing = await tx.userMiningPlan.findUnique({
    where: { userId_idempotencyKey: { userId, idempotencyKey: WELCOME_CONTRACT_KEY } },
  });
  if (existing) return existing;
  // Live mode: the gift is real hashrate, so it is only granted while capacity remains.
  if (isLiveMode() && (!(await isRateCovered(tx, plan.dailyRewardPerTh.toString())) || !(await assertCapacity(tx as Tx, plan.hashrateTh.toString())))) return null;
  const contract = await tx.userMiningPlan.create({
    data: {
      userId,
      planId: plan.id,
      planName: plan.name,
      hashrateTh: plan.hashrateTh,
      durationDays: plan.durationDays,
      priceUsdt: 0,
      dailyRewardPerTh: plan.dailyRewardPerTh,
      activatedAt: now,
      nextRewardDate: utcDay(now),
      idempotencyKey: WELCOME_CONTRACT_KEY,
    },
  });
  await notify(tx, userId, "notif.welcomeBonus", { hashrate: plan.hashrateTh.toString(), days: plan.durationDays });
  return contract;
}

export async function listUserContracts(db: DbOrTx, userId: string) {
  return db.userMiningPlan.findMany({ where: { userId }, orderBy: { activatedAt: "desc" } });
}

export function estimateContract(plan: { hashrateTh: { toString(): string }; dailyRewardPerTh: { toString(): string }; durationDays: number }, multiplier: string) {
  const daily = computeDailyReward(plan.hashrateTh, plan.dailyRewardPerTh, multiplier);
  return { daily: toDb(daily), total: toDb(daily.mul(plan.durationDays)) };
}
