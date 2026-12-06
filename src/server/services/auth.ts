import QRCode from "qrcode";
import type { Db, DbOrTx } from "@/lib/db";
import { isUniqueViolation } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { dec } from "@/lib/money";
import { randomCode, randomToken, sha256 } from "@/lib/ids";
import { hashPassword, verifyAgainstDummy, verifyPassword } from "@/server/auth/password";
import { createSession, revokeAllSessions, type SessionMeta } from "@/server/auth/sessions";
import { decryptSecret, encryptSecret } from "@/server/auth/crypto";
import { generateTotpSecret, otpauthUrl, verifyTotp } from "@/server/auth/totp";
import { emailSchema, passwordSchema, registerSchema } from "@/server/validation";
import { createWallet, postLedgerEntry } from "./ledger";
import { getSettings } from "./settings";
import { enforceRateLimit, hitRateLimit, resetRateLimit } from "./rate-limit";
import { grantWelcomeBonus } from "./plans";
import { isLiveMode } from "@/lib/mode";
import { writeAudit, type Actor } from "./audit";
import { appUrl, renderEmail, sendEmail } from "./email";
import { notify } from "./notifications";

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;
const MAX_FAILED_LOGINS = 8;
const LOCKOUT_MS = 15 * 60 * 1000;

async function roleId(db: DbOrTx, name: "USER" | "SUPPORT" | "ADMIN") {
  const role = await db.role.upsert({ where: { name }, create: { name }, update: {} });
  return role.id;
}

// ───────────────────────── Registration & e-mail verification ─────────────────────────

export async function registerUser(db: Db, raw: unknown, meta: SessionMeta = {}) {
  const input = registerSchema.parse(raw);
  await enforceRateLimit(db, `register:ip:${meta.ip ?? "unknown"}`, 10, 3600);
  const settings = await getSettings(db);
  if (!settings["auth.registrationOpen"]) throw new AppError("REGISTRATION_CLOSED");

  const passwordHash = await hashPassword(input.password);
  const userRoleId = await roleId(db, "USER");
  let user;
  try {
    user = await db.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          email: input.email,
          passwordHash,
          roleId: userRoleId,
          profile: { create: { fullName: input.fullName, country: input.country || null, locale: input.locale } },
        },
      });
      await createWallet(tx, u.id);
      // Live mode: real balances only come from real deposits and earnings — no starter credit.
      const credit = isLiveMode() ? dec(0) : dec(settings["wallet.signupDemoCredit"]);
      if (credit.gt(0)) {
        await postLedgerEntry(tx, {
          userId: u.id,
          type: "DEMO_CREDIT",
          amount: credit,
          idempotencyKey: `signup-credit:${u.id}`,
          referenceType: "user",
          referenceId: u.id,
          description: "Demo starter credit (simulated, no real value)",
        });
      }
      if (credit.gt(0)) await notify(tx, u.id, "notif.welcome", { credit: credit.toFixed(2) });
      const welcome = settings["plans.welcomeBonusEnabled"] ? await grantWelcomeBonus(tx, u.id) : null;
      await writeAudit(tx, { id: u.id, email: u.email, ip: meta.ip, userAgent: meta.userAgent }, {
        action: "user.register",
        entityType: "user",
        entityId: u.id,
        after: { email: u.email, locale: input.locale, welcomeHashrateTh: welcome ? welcome.hashrateTh.toString() : null },
      });
      return u;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError("EMAIL_TAKEN");
    throw e;
  }
  await issueEmailVerification(db, user.id);
  return user;
}

export async function issueEmailVerification(db: DbOrTx, userId: string) {
  const user = await db.user.findUnique({ where: { id: userId }, include: { profile: true } });
  if (!user || user.emailVerifiedAt) return;
  const token = randomToken(32);
  await db.verificationToken.updateMany({ where: { userId, type: "EMAIL_VERIFY", usedAt: null }, data: { usedAt: new Date() } });
  await db.verificationToken.create({
    data: { userId, type: "EMAIL_VERIFY", tokenHash: sha256(token), expiresAt: new Date(Date.now() + VERIFY_TTL_MS) },
  });
  const mail = renderEmail("verify", user.profile?.locale ?? "en", {
    name: user.profile?.fullName ?? "",
    link: appUrl(`/verify-email?token=${encodeURIComponent(token)}`),
  });
  await sendEmail(db, { to: user.email, ...mail });
  return token;
}

export async function resendVerification(db: Db, userId: string) {
  await enforceRateLimit(db, `verify-resend:${userId}`, 3, 3600);
  return issueEmailVerification(db, userId);
}

export async function verifyEmail(db: Db, token: string) {
  if (!token || token.length > 100) throw new AppError("INVALID_TOKEN");
  return db.$transaction(async (tx) => {
    const row = await tx.verificationToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!row || row.type !== "EMAIL_VERIFY" || row.usedAt || row.expiresAt.getTime() < Date.now()) throw new AppError("INVALID_TOKEN");
    await tx.verificationToken.update({ where: { id: row.id }, data: { usedAt: new Date() } });
    const user = await tx.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date() } });
    await writeAudit(tx, { id: user.id, email: user.email }, { action: "user.verify_email", entityType: "user", entityId: user.id });
    return user;
  });
}

// ───────────────────────── Login ─────────────────────────

export type LoginResult = { token: string; twoFactorPending: boolean; userId: string };

export async function login(db: Db, raw: { email: unknown; password: unknown }, meta: SessionMeta = {}): Promise<LoginResult> {
  const emailParsed = emailSchema.safeParse(raw.email);
  const password = typeof raw.password === "string" ? raw.password.slice(0, 128) : "";
  const email = emailParsed.success ? emailParsed.data : "invalid";

  await enforceRateLimit(db, `login:ip:${meta.ip ?? "unknown"}`, 30, 900);
  await enforceRateLimit(db, `login:email:${email}`, 10, 900);

  const user = emailParsed.success ? await db.user.findUnique({ where: { email } }) : null;
  if (!user) {
    await verifyAgainstDummy(password);
    throw new AppError("INVALID_CREDENTIALS");
  }
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) throw new AppError("ACCOUNT_LOCKED");

  const ok = await verifyPassword(user.passwordHash, password);
  if (!ok) {
    const failed = user.failedLoginCount + 1;
    const lock = failed >= MAX_FAILED_LOGINS;
    await db.user.update({
      where: { id: user.id },
      data: { failedLoginCount: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + LOCKOUT_MS) : undefined },
    });
    await writeAudit(db, { id: user.id, email: user.email, ip: meta.ip, userAgent: meta.userAgent }, {
      action: lock ? "auth.locked" : "auth.login_failed",
      entityType: "user",
      entityId: user.id,
    });
    throw new AppError(lock ? "ACCOUNT_LOCKED" : "INVALID_CREDENTIALS");
  }
  if (user.status === "SUSPENDED") throw new AppError("ACCOUNT_SUSPENDED");

  await db.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() } });
  const { token } = await createSession(db, user.id, { ...meta, twoFactorPending: user.twoFactorEnabled });
  await resetRateLimit(db, `login:email:${email}`);
  await writeAudit(db, { id: user.id, email: user.email, ip: meta.ip, userAgent: meta.userAgent }, {
    action: user.twoFactorEnabled ? "auth.login_password_ok" : "auth.login",
    entityType: "user",
    entityId: user.id,
  });
  return { token, twoFactorPending: user.twoFactorEnabled, userId: user.id };
}

/** Second login step: TOTP code or a single-use backup code. */
export async function completeTwoFactorLogin(db: Db, sessionId: string, code: string, meta: SessionMeta = {}) {
  await enforceRateLimit(db, `2fa:${sessionId}`, 6, 300);
  const session = await db.session.findUnique({ where: { id: sessionId }, include: { user: true } });
  if (!session || session.revokedAt || session.expiresAt.getTime() < Date.now() || !session.twoFactorPending) throw new AppError("SESSION_INVALID");
  await verifySecondFactor(db, session.user, code);
  await db.session.update({ where: { id: sessionId }, data: { twoFactorPending: false } });
  await writeAudit(db, { id: session.userId, email: session.user.email, ip: meta.ip, userAgent: meta.userAgent }, { action: "auth.login", entityType: "user", entityId: session.userId, after: { twoFactor: true } });
}

async function verifySecondFactor(
  db: DbOrTx,
  user: { id: string; twoFactorEnabled: boolean; twoFactorSecret: string | null; twoFactorLastStep: number | null; twoFactorBackupCodes: string[] },
  code: string,
) {
  if (!user.twoFactorEnabled || !user.twoFactorSecret) throw new AppError("TWO_FACTOR_NOT_ENABLED");
  const clean = code.trim();
  if (/^\d{6}$/.test(clean)) {
    const step = verifyTotp(decryptSecret(user.twoFactorSecret), clean);
    if (step === null || (user.twoFactorLastStep !== null && step <= user.twoFactorLastStep)) throw new AppError("INVALID_CODE");
    // Conditional update = replay protection even under concurrency.
    const res = await db.user.updateMany({
      where: { id: user.id, OR: [{ twoFactorLastStep: null }, { twoFactorLastStep: { lt: step } }] },
      data: { twoFactorLastStep: step },
    });
    if (res.count === 0) throw new AppError("INVALID_CODE");
    return;
  }
  const hashed = sha256(clean.toUpperCase().replace("-", ""));
  if (!user.twoFactorBackupCodes.includes(hashed)) throw new AppError("INVALID_CODE");
  await db.user.update({ where: { id: user.id }, data: { twoFactorBackupCodes: user.twoFactorBackupCodes.filter((h) => h !== hashed) } });
}

// ───────────────────────── Two-factor setup ─────────────────────────

export async function beginTwoFactorSetup(db: Db, userId: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.twoFactorEnabled) throw new AppError("TWO_FACTOR_ALREADY_ENABLED");
  const secret = generateTotpSecret();
  await db.user.update({ where: { id: userId }, data: { twoFactorPendingSecret: encryptSecret(secret) } });
  const url = otpauthUrl(secret, user.email, isLiveMode() ? "Cloud Mining Pro" : undefined);
  const qrDataUrl = await QRCode.toDataURL(url, { margin: 1, width: 220, color: { dark: "#0b1220", light: "#ffffff" } });
  return { secret, otpauthUrl: url, qrDataUrl };
}

export async function confirmTwoFactorSetup(db: Db, actor: Actor & { id: string }, code: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: actor.id } });
  if (user.twoFactorEnabled) throw new AppError("TWO_FACTOR_ALREADY_ENABLED");
  if (!user.twoFactorPendingSecret) throw new AppError("TWO_FACTOR_SETUP_MISSING");
  const secret = decryptSecret(user.twoFactorPendingSecret);
  const step = verifyTotp(secret, code);
  if (step === null) throw new AppError("INVALID_CODE");
  const backupCodes = Array.from({ length: 10 }, () => `${randomCode(4)}-${randomCode(4)}`);
  await db.user.update({
    where: { id: actor.id },
    data: {
      twoFactorEnabled: true,
      twoFactorSecret: encryptSecret(secret),
      twoFactorPendingSecret: null,
      twoFactorLastStep: step,
      twoFactorBackupCodes: backupCodes.map((c) => sha256(c.replace("-", ""))),
    },
  });
  await writeAudit(db, actor, { action: "auth.2fa_enabled", entityType: "user", entityId: actor.id });
  return { backupCodes };
}

export async function disableTwoFactor(db: Db, actor: Actor & { id: string }, password: string, code: string) {
  await enforceRateLimit(db, `2fa-disable:${actor.id}`, 5, 900);
  const user = await db.user.findUniqueOrThrow({ where: { id: actor.id } });
  if (!user.twoFactorEnabled) throw new AppError("TWO_FACTOR_NOT_ENABLED");
  if (!(await verifyPassword(user.passwordHash, password))) throw new AppError("INVALID_PASSWORD");
  await verifySecondFactor(db, user, code);
  await db.user.update({
    where: { id: actor.id },
    data: { twoFactorEnabled: false, twoFactorSecret: null, twoFactorPendingSecret: null, twoFactorBackupCodes: [], twoFactorLastStep: null },
  });
  await writeAudit(db, actor, { action: "auth.2fa_disabled", entityType: "user", entityId: actor.id });
}

// ───────────────────────── Passwords ─────────────────────────

/** Always resolves the same way whether or not the account exists (no enumeration). */
export async function requestPasswordReset(db: Db, rawEmail: unknown, meta: SessionMeta = {}) {
  await enforceRateLimit(db, `reset:ip:${meta.ip ?? "unknown"}`, 10, 3600);
  const parsed = emailSchema.safeParse(rawEmail);
  if (!parsed.success) return;
  const limited = await hitRateLimit(db, `reset:email:${parsed.data}`, 3, 3600);
  if (!limited.ok) return;
  const user = await db.user.findUnique({ where: { email: parsed.data }, include: { profile: true } });
  if (!user || user.status !== "ACTIVE") return;
  const token = randomToken(32);
  await db.verificationToken.updateMany({ where: { userId: user.id, type: "PASSWORD_RESET", usedAt: null }, data: { usedAt: new Date() } });
  await db.verificationToken.create({
    data: { userId: user.id, type: "PASSWORD_RESET", tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) },
  });
  const mail = renderEmail("reset", user.profile?.locale ?? "en", { link: appUrl(`/reset-password?token=${encodeURIComponent(token)}`) });
  await sendEmail(db, { to: user.email, ...mail });
  await writeAudit(db, { id: user.id, email: user.email, ip: meta.ip, userAgent: meta.userAgent }, { action: "auth.password_reset_requested", entityType: "user", entityId: user.id });
  return token;
}

export async function resetPassword(db: Db, token: string, newPassword: string, meta: SessionMeta = {}) {
  const password = passwordSchema.parse(newPassword);
  if (!token || token.length > 100) throw new AppError("INVALID_TOKEN");
  const passwordHash = await hashPassword(password);
  await db.$transaction(async (tx) => {
    const row = await tx.verificationToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!row || row.type !== "PASSWORD_RESET" || row.usedAt || row.expiresAt.getTime() < Date.now()) throw new AppError("INVALID_TOKEN");
    const used = await tx.verificationToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
    if (used.count === 0) throw new AppError("INVALID_TOKEN");
    const user = await tx.user.update({ where: { id: row.userId }, data: { passwordHash, failedLoginCount: 0, lockedUntil: null } });
    await revokeAllSessions(tx, user.id);
    await writeAudit(tx, { id: user.id, email: user.email, ip: meta.ip, userAgent: meta.userAgent }, { action: "auth.password_reset", entityType: "user", entityId: user.id });
  });
}

export async function changePassword(db: Db, actor: Actor & { id: string }, currentSessionId: string, current: string, next: string) {
  await enforceRateLimit(db, `change-password:${actor.id}`, 5, 900);
  const password = passwordSchema.parse(next);
  const user = await db.user.findUniqueOrThrow({ where: { id: actor.id } });
  if (!(await verifyPassword(user.passwordHash, current))) throw new AppError("INVALID_PASSWORD");
  await db.user.update({ where: { id: actor.id }, data: { passwordHash: await hashPassword(password) } });
  await revokeAllSessions(db, actor.id, currentSessionId);
  await writeAudit(db, actor, { action: "auth.password_changed", entityType: "user", entityId: actor.id });
}

export async function updateProfile(db: Db, actor: Actor & { id: string }, data: { fullName: string; country?: string; phone?: string; locale: string }) {
  const before = await db.userProfile.findUnique({ where: { userId: actor.id } });
  const after = await db.userProfile.upsert({
    where: { userId: actor.id },
    create: { userId: actor.id, fullName: data.fullName, country: data.country || null, phone: data.phone || null, locale: data.locale },
    update: { fullName: data.fullName, country: data.country || null, phone: data.phone || null, locale: data.locale },
  });
  await writeAudit(db, actor, { action: "user.profile_update", entityType: "user_profile", entityId: actor.id, before, after });
  return after;
}

export { roleId };
