"use server";

import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { LOCALE_COOKIE } from "@/i18n/config";
import { requireUser } from "@/server/auth/current";
import { listActiveSessions, revokeAllSessions, revokeSession } from "@/server/auth/sessions";
import { beginTwoFactorSetup, changePassword, confirmTwoFactorSetup, disableTwoFactor, updateProfile } from "@/server/services/auth";
import { markAllRead } from "@/server/services/notifications";
import { writeAudit } from "@/server/services/audit";
import { profileSchema } from "@/server/validation";
import { run, str, type ActionResult } from "./result";

export async function updateProfileAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requireUser();
    const data = profileSchema.parse({ fullName: str(form, "fullName"), country: str(form, "country"), phone: str(form, "phone"), locale: str(form, "locale") });
    await updateProfile(db, actor, data);
    (await cookies()).set(LOCALE_COOKIE, data.locale, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
    return { ok: true, message: "settings.profileSaved" };
  });
}

export async function changePasswordAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor, session } = await requireUser();
    const next = str(form, "newPassword");
    if (next !== str(form, "confirmPassword")) return { ok: false, error: "VALIDATION", fieldErrors: { confirmPassword: "PASSWORD_MISMATCH" } };
    try {
      await changePassword(db, actor, session.id, str(form, "currentPassword"), next);
    } catch (e) {
      if (e instanceof Error && e.name === "ZodError") {
        const msg = (e as unknown as { issues: { message: string }[] }).issues[0]?.message ?? "VALIDATION";
        return { ok: false, error: "VALIDATION", fieldErrors: { newPassword: /^[A-Z_]+$/.test(msg) ? msg : "VALIDATION" } };
      }
      if (e instanceof AppError && e.code === "INVALID_PASSWORD") return { ok: false, error: "INVALID_PASSWORD", fieldErrors: { currentPassword: "INVALID_PASSWORD" } };
      throw e;
    }
    return { ok: true, message: "settings.passwordChanged" };
  });
}

export async function beginTwoFactorAction(_prev: ActionResult<{ secret: string; qrDataUrl: string }>, _form: FormData): Promise<ActionResult<{ secret: string; qrDataUrl: string }>> {
  return run(async () => {
    const { user } = await requireUser();
    const { secret, qrDataUrl } = await beginTwoFactorSetup(db, user.id);
    return { ok: true, data: { secret, qrDataUrl } };
  });
}

export async function confirmTwoFactorAction(_prev: ActionResult<{ backupCodes: string[] }>, form: FormData): Promise<ActionResult<{ backupCodes: string[] }>> {
  return run(async () => {
    const { actor } = await requireUser();
    const code = str(form, "code").trim();
    if (!/^\d{6}$/.test(code)) return { ok: false, error: "INVALID_CODE", fieldErrors: { code: "INVALID_CODE" } };
    const { backupCodes } = await confirmTwoFactorSetup(db, actor, code);
    return { ok: true, message: "settings.enabled2fa", data: { backupCodes } };
  });
}

export async function disableTwoFactorAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requireUser();
    await disableTwoFactor(db, actor, str(form, "password"), str(form, "code"));
    return { ok: true, message: "settings.disabled2fa" };
  });
}

export async function revokeSessionAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor, session } = await requireUser();
    const id = str(form, "sessionId");
    if (id === session.id) throw new AppError("CANNOT_MODIFY_SELF");
    const owned = (await listActiveSessions(db, actor.id)).some((s) => s.id === id);
    if (!owned) throw new AppError("NOT_FOUND");
    await revokeSession(db, id, actor.id);
    await writeAudit(db, actor, { action: "auth.session_revoked", entityType: "session", entityId: id.slice(0, 12) });
    return { ok: true, message: "admin.done" };
  });
}

export async function revokeOtherSessionsAction(_prev: ActionResult, _form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor, session } = await requireUser();
    await revokeAllSessions(db, actor.id, session.id);
    await writeAudit(db, actor, { action: "auth.sessions_revoked", entityType: "user", entityId: actor.id });
    return { ok: true, message: "admin.done" };
  });
}

export async function markNotificationsReadAction(_prev: ActionResult, _form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { user } = await requireUser();
    await markAllRead(db, user.id);
    return { ok: true };
  });
}
