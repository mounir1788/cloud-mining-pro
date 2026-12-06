"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { LOCALE_COOKIE, isLocale } from "@/i18n/config";
import { createSession, revokeSession } from "@/server/auth/sessions";
import { clearSessionCookie, getRequestMeta, getSession, requireUser, setSessionCookie } from "@/server/auth/current";
import {
  completeTwoFactorLogin, login, registerUser, requestPasswordReset, resendVerification, resetPassword,
} from "@/server/services/auth";
import { writeAudit } from "@/server/services/audit";
import { bool, run, str, type ActionResult } from "./result";

/** Only same-site relative paths are accepted as post-login targets (no open redirect). */
function safeNext(raw: string): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return "/dashboard";
  return raw.slice(0, 200);
}

async function setLocaleCookie(locale: string | null | undefined) {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
}

export async function registerAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  let ok = false;
  const result = await run(async () => {
    const password = str(form, "password");
    if (password !== str(form, "confirmPassword")) {
      return { ok: false, error: "VALIDATION", fieldErrors: { confirmPassword: "PASSWORD_MISMATCH" } };
    }
    const meta = await getRequestMeta();
    const user = await registerUser(db, {
      fullName: str(form, "fullName"),
      email: str(form, "email"),
      password,
      country: str(form, "country"),
      locale: str(form, "locale") || "en",
      acceptTerms: bool(form, "acceptTerms"),
    }, meta);
    const { token } = await createSession(db, user.id, meta);
    await setSessionCookie(token);
    await setLocaleCookie(str(form, "locale"));
    ok = true;
    return { ok: true };
  });
  if (ok) redirect("/dashboard?welcome=1");
  return result;
}

export async function loginAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  let target: string | null = null;
  const result = await run(async () => {
    const meta = await getRequestMeta();
    const res = await login(db, { email: str(form, "email"), password: str(form, "password") }, meta);
    await setSessionCookie(res.token);
    const profile = await db.userProfile.findUnique({ where: { userId: res.userId }, select: { locale: true } });
    await setLocaleCookie(profile?.locale);
    target = res.twoFactorPending ? `/login/2fa?next=${encodeURIComponent(safeNext(str(form, "next")))}` : safeNext(str(form, "next"));
    return { ok: true };
  });
  if (target) redirect(target);
  return result;
}

export async function twoFactorLoginAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  let target: string | null = null;
  const result = await run(async () => {
    const session = await getSession();
    if (!session || !session.twoFactorPending) throw new AppError("SESSION_INVALID");
    await completeTwoFactorLogin(db, session.id, str(form, "code"), await getRequestMeta());
    target = safeNext(str(form, "next"));
    return { ok: true };
  });
  if (target) redirect(target);
  return result;
}

export async function logoutAction(): Promise<void> {
  const session = await getSession();
  if (session) {
    await revokeSession(db, session.id, session.userId);
    await writeAudit(db, { id: session.userId, email: session.user.email, ...(await getRequestMeta()) }, { action: "auth.logout", entityType: "user", entityId: session.userId });
  }
  await clearSessionCookie();
  redirect("/");
}

export async function forgotPasswordAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    await requestPasswordReset(db, str(form, "email"), await getRequestMeta());
    // Same answer whether or not the account exists (no account enumeration).
    return { ok: true, message: "auth.forgotSent" };
  });
}

export async function resetPasswordAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const password = str(form, "password");
    if (password !== str(form, "confirmPassword")) {
      return { ok: false, error: "VALIDATION", fieldErrors: { confirmPassword: "PASSWORD_MISMATCH" } };
    }
    try {
      await resetPassword(db, str(form, "token"), password, await getRequestMeta());
    } catch (e) {
      // passwordSchema errors are reported on the "password" field
      if (e instanceof Error && e.name === "ZodError") {
        const issue = (e as unknown as { issues: { message: string }[] }).issues[0];
        return { ok: false, error: "VALIDATION", fieldErrors: { password: /^[A-Z_]+$/.test(issue?.message ?? "") ? issue.message : "VALIDATION" } };
      }
      throw e;
    }
    await clearSessionCookie();
    return { ok: true, message: "auth.resetDone" };
  });
}

export async function resendVerificationAction(_prev: ActionResult, _form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { user } = await requireUser();
    if (user.emailVerifiedAt) return { ok: true, message: "auth.verifySuccess" };
    await resendVerification(db, user.id);
    return { ok: true, message: "auth.resent" };
  });
}
