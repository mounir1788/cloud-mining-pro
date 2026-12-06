"use server";

import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { requirePermission } from "@/server/auth/current";
import { adjustBalance, markEmailVerified, setUserRole, setUserStatus } from "@/server/services/admin-users";
import { confirmDeposit, rejectDeposit } from "@/server/services/deposits";
import { approveWithdrawal, completeWithdrawal, rejectWithdrawal } from "@/server/services/withdrawals";
import { createPlan, updatePlan } from "@/server/services/plans";
import { pauseContract, resumeContract, runSimulation, setSimulationPaused } from "@/server/services/simulation";
import { SETTING_DEFS, updateSetting, type SettingKey } from "@/server/services/settings";
import { deleteAnnouncement, deleteFaq, saveAnnouncement, saveContentBlock, saveFaq } from "@/server/services/cms";
import { markContactHandled, replyTicket, setTicketStatus } from "@/server/services/support";
import { bool, run, str, type ActionResult } from "./result";
import { deletePoolEarning, recordPoolEarning } from "@/server/services/pool-earnings";
import { antpoolProbe, type AntpoolProbe } from "@/server/integrations/antpool";
import { antpoolConfigured, env } from "@/lib/env";
import { isLiveMode } from "@/lib/mode";

/* Every admin action re-checks its own permission server-side: hiding buttons is never enough. */

// ───────── Users ─────────
export async function setUserStatusAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requirePermission("admin:users");
    const status = str(form, "status");
    if (status !== "ACTIVE" && status !== "SUSPENDED") throw new AppError("INVALID_REQUEST");
    await setUserStatus(db, actor, str(form, "userId"), status, str(form, "reason"));
    return { ok: true, message: "admin.done" };
  });
}

export async function setUserRoleAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requirePermission("admin:users");
    const role = str(form, "role");
    if (role !== "USER" && role !== "SUPPORT" && role !== "ADMIN") throw new AppError("INVALID_REQUEST");
    await setUserRole(db, actor, str(form, "userId"), role);
    return { ok: true, message: "admin.done" };
  });
}

export async function markEmailVerifiedAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requirePermission("admin:users");
    await markEmailVerified(db, actor, str(form, "userId"));
    return { ok: true, message: "admin.done" };
  });
}

export async function adjustBalanceAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requirePermission("admin:finance");
    if (str(form, "userId") === actor.id) throw new AppError("CANNOT_MODIFY_SELF"); // no self-credit
    await adjustBalance(db, actor, str(form, "userId"), str(form, "amount"), str(form, "reason"));
    return { ok: true, message: "admin.done" };
  });
}

// ───────── Demo deposits & withdrawals ─────────
const REVIEW = {
  confirmDeposit, rejectDeposit, approveWithdrawal, rejectWithdrawal, completeWithdrawal,
} as const;

export async function reviewAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requirePermission("admin:finance");
    const op = str(form, "op") as keyof typeof REVIEW;
    if (!(op in REVIEW)) throw new AppError("INVALID_REQUEST");
    const note = str(form, "note").slice(0, 300) || undefined;
    if (op === "completeWithdrawal") await completeWithdrawal(db, actor, str(form, "id"), note, str(form, "reference"));
    else await REVIEW[op](db, actor, str(form, "id"), note);
    return { ok: true, message: "admin.done" };
  });
}

// ───────── Plans ─────────
export async function savePlanAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requirePermission("admin:plans");
    const input = {
      slug: str(form, "slug"), name: str(form, "name"),
      descriptionEn: str(form, "descriptionEn"), descriptionAr: str(form, "descriptionAr"), descriptionFr: str(form, "descriptionFr"),
      hashrateTh: str(form, "hashrateTh"), durationDays: str(form, "durationDays"), priceUsdt: str(form, "priceUsdt"),
      dailyRewardPerTh: str(form, "dailyRewardPerTh"), isActive: bool(form, "isActive"), isFeatured: bool(form, "isFeatured"),
      salesOpen: bool(form, "salesOpen"), sortOrder: str(form, "sortOrder") || "0",
    };
    const id = str(form, "id");
    if (id) await updatePlan(db, actor, id, input);
    else await createPlan(db, actor, input);
    return { ok: true, message: "common.saved" };
  });
}

// ───────── Simulation engine ─────────
export async function setSimulationPausedAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requirePermission("admin:simulation");
    await setSimulationPaused(db, str(form, "paused") === "true", actor);
    return { ok: true, message: "admin.done" };
  });
}

export async function runSimulationNowAction(_p: ActionResult<{ created: number; amount: string; status: string }>, _form: FormData): Promise<ActionResult<{ created: number; amount: string; status: string }>> {
  return run(async () => {
    const { actor } = await requirePermission("admin:simulation");
    const s = await runSimulation(db, { trigger: "ADMIN", actor });
    return { ok: true, data: { created: s.rewardsCreated, amount: s.totalAmount, status: s.status } };
  });
}

export async function contractAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requirePermission("admin:simulation");
    const id = str(form, "contractId");
    if (str(form, "op") === "pause") await pauseContract(db, actor, id);
    else if (str(form, "op") === "resume") await resumeContract(db, actor, id);
    else throw new AppError("INVALID_REQUEST");
    return { ok: true, message: "admin.done" };
  });
}

// ───────── Platform settings ─────────
export async function updateSettingAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const key = str(form, "key") as SettingKey;
    if (!(key in SETTING_DEFS) || key === "simulation.paused") throw new AppError("INVALID_REQUEST");
    const { actor } = await requirePermission(key === "simulation.rewardMultiplier" ? "admin:simulation" : "admin:settings");
    const def = SETTING_DEFS[key];
    const kind = typeof def.default;
    const raw = str(form, "value").trim();
    const value = kind === "boolean" ? bool(form, "value") : kind === "number" ? Number.parseInt(raw, 10) : raw;
    try {
      await updateSetting(db, key, value, actor);
    } catch (e) {
      if (e instanceof Error && e.name === "ZodError") return { ok: false, error: "VALIDATION", fieldErrors: { value: "VALIDATION" } };
      throw e;
    }
    return { ok: true, message: "admin.settings.saved" };
  });
}

// ───────── CMS ─────────
export async function saveFaqAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requirePermission("admin:cms");
    await saveFaq(db, actor, str(form, "id") || null, {
      questionEn: str(form, "questionEn"), answerEn: str(form, "answerEn"),
      questionAr: str(form, "questionAr"), answerAr: str(form, "answerAr"),
      questionFr: str(form, "questionFr"), answerFr: str(form, "answerFr"),
      sortOrder: str(form, "sortOrder") || "0", isPublished: bool(form, "isPublished"),
    });
    return { ok: true, message: "common.saved" };
  });
}

export async function deleteFaqAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requirePermission("admin:cms");
    await deleteFaq(db, actor, str(form, "id"));
    return { ok: true, message: "admin.done" };
  });
}

export async function saveContentAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requirePermission("admin:cms");
    await saveContentBlock(db, actor, str(form, "key"), str(form, "locale"), str(form, "value").slice(0, 5000));
    return { ok: true, message: "common.saved" };
  });
}

export async function saveAnnouncementAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requirePermission("admin:cms");
    await saveAnnouncement(db, actor, str(form, "id") || null, {
      titleEn: str(form, "titleEn"), titleAr: str(form, "titleAr"), titleFr: str(form, "titleFr"),
      bodyEn: str(form, "bodyEn"), bodyAr: str(form, "bodyAr"), bodyFr: str(form, "bodyFr"),
      level: str(form, "level") || "INFO", isActive: bool(form, "isActive"),
    });
    return { ok: true, message: "common.saved" };
  });
}

export async function deleteAnnouncementAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requirePermission("admin:cms");
    await deleteAnnouncement(db, actor, str(form, "id"));
    return { ok: true, message: "admin.done" };
  });
}

// ───────── Support ─────────
export async function staffReplyAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requirePermission("support:manage");
    await replyTicket(db, actor, str(form, "ticketId"), { message: str(form, "message") }, true);
    return { ok: true };
  });
}

export async function staffTicketStatusAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requirePermission("support:manage");
    const status = str(form, "status");
    if (!["OPEN", "ANSWERED", "CLOSED"].includes(status)) throw new AppError("INVALID_REQUEST");
    await setTicketStatus(db, actor, str(form, "ticketId"), status as "OPEN" | "ANSWERED" | "CLOSED", true);
    return { ok: true, message: "admin.done" };
  });
}

export async function markContactHandledAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requirePermission("support:manage");
    await markContactHandled(db, actor, str(form, "id"));
    return { ok: true, message: "admin.done" };
  });
}

// ───────── Live mode: farm earnings ─────────
export async function recordEarningsAction(_p: ActionResult<{ created: number; amount: string }>, form: FormData): Promise<ActionResult<{ created: number; amount: string }>> {
  return run(async () => {
    const { actor } = await requirePermission("admin:simulation");
    if (!isLiveMode()) throw new AppError("INVALID_REQUEST");
    await recordPoolEarning(db, actor, {
      day: str(form, "day"), btcAmount: str(form, "btcAmount").trim(), btcUsdtRate: str(form, "btcUsdtRate").trim(),
      poolHashrateTh: str(form, "poolHashrateTh").trim(), note: str(form, "note"),
    });
    // Distribute right away: every contract entitled to that day receives its share.
    const s = await runSimulation(db, { trigger: "ADMIN", actor });
    return { ok: true, message: "admin.earnings.recorded", data: { created: s.rewardsCreated, amount: s.totalAmount } };
  });
}

export async function deleteEarningsAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requirePermission("admin:simulation");
    await deletePoolEarning(db, actor, str(form, "id"));
    return { ok: true, message: "admin.done" };
  });
}

export async function antpoolTestAction(_p: ActionResult<AntpoolProbe[]>, _form: FormData): Promise<ActionResult<AntpoolProbe[]>> {
  return run(async () => {
    await requirePermission("admin:simulation");
    if (!antpoolConfigured()) throw new AppError("ANTPOOL_NOT_CONFIGURED");
    const e = env();
    const cfg = { apiKey: e.ANTPOOL_API_KEY!, apiSecret: e.ANTPOOL_API_SECRET!, userId: e.ANTPOOL_USER_ID!, coin: e.ANTPOOL_COIN };
    const results = [await antpoolProbe(cfg, "account"), await antpoolProbe(cfg, "hashrate")];
    return { ok: true, data: results };
  });
}
