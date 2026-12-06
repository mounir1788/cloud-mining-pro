import "server-only";
import { db } from "@/lib/db";
import { listPublicPlans, estimateContract, WELCOME_PLAN_SLUG } from "@/server/services/plans";
import { getSetting } from "@/server/services/settings";
import type { PlanView } from "@/components/marketing/plan-card";
import type { Locale } from "@/i18n/config";
import { isLiveMode } from "@/lib/mode";
import { dec } from "@/lib/money";
import { averagePerTh, capacityStatus } from "@/server/services/pool-earnings";

export async function getPlanViews(locale: Locale): Promise<{ plans: PlanView[]; multiplier: string; live: boolean; hasHistory: boolean }> {
  const live = isLiveMode();
  const [plans, multiplier, avg, capacity] = await Promise.all([
    listPublicPlans(db),
    getSetting(db, "simulation.rewardMultiplier"),
    live ? averagePerTh(db) : Promise.resolve(null),
    live ? capacityStatus(db) : Promise.resolve(null),
  ]);
  return {
    multiplier,
    live,
    hasHistory: avg !== null,
    plans: plans.map((p) => {
      // Live: fixed payout per TH/s set on the plan; sold only while the farm's actual recent
      // earnings per TH/s cover it and capacity remains.
      const rate = p.dailyRewardPerTh;
      const est = estimateContract(p, live ? "1" : multiplier);
      const covered = !live || (avg !== null && dec(avg).gte(dec(rate)));
      return {
        id: p.id,
        name: p.name,
        description: (locale === "ar" ? p.descriptionAr : locale === "fr" ? p.descriptionFr : p.descriptionEn) || p.descriptionEn,
        hashrateTh: p.hashrateTh.toString(),
        durationDays: p.durationDays,
        priceUsdt: p.priceUsdt.toString(),
        dailyRewardPerTh: rate.toString(),
        estDaily: est.daily,
        estTotal: est.total,
        isFeatured: p.isFeatured,
        live,
        hasHistory: true,
        soldOut: !p.salesOpen || (capacity ? dec(p.hashrateTh).gt(dec(capacity.availableTh)) : false) || !covered,
      };
    }),
  };
}

/** The free welcome hashrate offered to new accounts, or null when switched off. */
export async function getWelcomeOffer(): Promise<{ hashrate: string; days: number } | null> {
  const [enabled, plan] = await Promise.all([
    getSetting(db, "plans.welcomeBonusEnabled"),
    db.miningPlan.findUnique({ where: { slug: WELCOME_PLAN_SLUG }, select: { hashrateTh: true, durationDays: true } }),
  ]);
  if (!enabled || !plan) return null;
  return { hashrate: plan.hashrateTh.toString(), days: plan.durationDays };
}
