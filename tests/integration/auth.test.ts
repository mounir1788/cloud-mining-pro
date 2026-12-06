import { beforeEach, describe, expect, it } from "vitest";
import { db, resetDb, makeUser, setSettingRaw } from "../helpers/db";
import {
  registerUser, verifyEmail, issueEmailVerification, login, completeTwoFactorLogin, requestPasswordReset, resetPassword,
  beginTwoFactorSetup, confirmTwoFactorSetup, disableTwoFactor, changePassword,
} from "@/server/services/auth";
import { validateSessionToken, revokeAllSessions } from "@/server/auth/sessions";
import { generateTotp, totpStep } from "@/server/auth/totp";
import { sha256 } from "@/lib/ids";
import { verifyLedgerConsistency } from "@/server/services/ledger";
import { setUserStatus } from "@/server/services/admin-users";

const reg = (over: Record<string, unknown> = {}) => ({
  fullName: "Alice Demo",
  email: "Alice@Example.com",
  password: "Sup3r-Secret-Pass",
  country: "FR",
  locale: "fr",
  acceptTerms: true,
  ...over,
});


describe("registration", () => {
  beforeEach(resetDb);

  it("creates user, profile, wallet and the demo starter credit in the ledger", async () => {
    const user = await registerUser(db, reg(), { ip: "1.1.1.1" });
    expect(user.email).toBe("alice@example.com"); // normalized
    const full = await db.user.findUniqueOrThrow({ where: { id: user.id }, include: { profile: true, wallet: true, role: true } });
    expect(full.role.name).toBe("USER");
    expect(full.profile?.locale).toBe("fr");
    expect(full.wallet?.availableBalance.toString()).toBe("500");
    const entries = await db.ledgerEntry.findMany({ where: { userId: user.id } });
    expect(entries).toHaveLength(1);
    expect(entries[0].type).toBe("DEMO_CREDIT");
    expect(await verifyLedgerConsistency(db, user.id)).toEqual([]);
  });

  it("hashes passwords with Argon2id (never stores plain text)", async () => {
    const user = await registerUser(db, reg());
    const row = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.passwordHash.startsWith("$argon2id$")).toBe(true);
    expect(row.passwordHash).not.toContain("Sup3r-Secret-Pass");
  });

  it("rejects duplicate e-mails (case-insensitive)", async () => {
    await registerUser(db, reg());
    await expect(registerUser(db, reg({ email: "ALICE@example.com" }))).rejects.toMatchObject({ code: "EMAIL_TAKEN" });
  });

  it("rejects weak passwords and missing terms acceptance", async () => {
    await expect(registerUser(db, reg({ password: "short1" }))).rejects.toThrow();
    await expect(registerUser(db, reg({ password: "onlyletterslong" }))).rejects.toThrow();
    await expect(registerUser(db, reg({ acceptTerms: false }))).rejects.toThrow();
  });

  it("respects the registration-closed setting", async () => {
    await setSettingRaw("auth.registrationOpen", false);
    await expect(registerUser(db, reg())).rejects.toMatchObject({ code: "REGISTRATION_CLOSED" });
  });

  it("sends a verification e-mail whose token works exactly once", async () => {
    const user = await registerUser(db, reg());
    const mail = await db.emailOutbox.findFirstOrThrow({ where: { to: user.email } });
    expect(mail.status).toBe("LOGGED"); // no SMTP in tests
    expect(mail.text).toContain("simul"); // demo notice in French footer
    expect(mail.text).toContain("token=[redacted]"); // one-time tokens are never stored in the outbox
    // issuing a new link invalidates the previous one; the returned token is what the e-mail carries
    const token = (await issueEmailVerification(db, user.id))!;
    // only the hash is stored
    expect(await db.verificationToken.count({ where: { tokenHash: token } })).toBe(0);
    expect(await db.verificationToken.count({ where: { tokenHash: sha256(token) } })).toBe(1);
    const verified = await verifyEmail(db, token);
    expect(verified.emailVerifiedAt).not.toBeNull();
    await expect(verifyEmail(db, token)).rejects.toMatchObject({ code: "INVALID_TOKEN" });
    await expect(verifyEmail(db, "forged-token-value-1234567890")).rejects.toMatchObject({ code: "INVALID_TOKEN" });
  });
});

describe("login & sessions", () => {
  beforeEach(resetDb);

  it("logs in with correct credentials and creates an opaque DB session", async () => {
    await registerUser(db, reg());
    const res = await login(db, { email: "alice@example.com", password: "Sup3r-Secret-Pass" }, { ip: "2.2.2.2", userAgent: "vitest" });
    expect(res.twoFactorPending).toBe(false);
    const s = await validateSessionToken(db, res.token);
    expect(s?.user.email).toBe("alice@example.com");
    // the raw token is never stored
    expect(await db.session.count({ where: { id: res.token } })).toBe(0);
  });

  it("returns the same generic error for unknown e-mail and wrong password", async () => {
    await registerUser(db, reg());
    await expect(login(db, { email: "nobody@example.com", password: "x" })).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    await expect(login(db, { email: "alice@example.com", password: "wrong-password-1" })).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
  });

  it("locks the account after repeated failures", async () => {
    await registerUser(db, reg());
    for (let i = 0; i < 7; i++) {
      await expect(login(db, { email: "alice@example.com", password: `bad-${i}` }, { ip: `9.9.9.${i}` })).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    }
    await expect(login(db, { email: "alice@example.com", password: "bad-8" }, { ip: "9.9.9.8" })).rejects.toMatchObject({ code: "ACCOUNT_LOCKED" });
    // even the right password is refused while locked
    await expect(login(db, { email: "alice@example.com", password: "Sup3r-Secret-Pass" }, { ip: "9.9.9.9" })).rejects.toMatchObject({ code: "ACCOUNT_LOCKED" });
  });

  it("rate-limits login attempts per e-mail", async () => {
    await registerUser(db, reg());
    let limited = false;
    for (let i = 0; i < 12; i++) {
      try {
        await login(db, { email: "ghost@example.com", password: "nope" }, { ip: `5.5.5.${i}` });
      } catch (e) {
        if ((e as { code?: string }).code === "RATE_LIMITED") limited = true;
      }
    }
    expect(limited).toBe(true);
  });

  it("revoked and suspended sessions are rejected", async () => {
    const u = await registerUser(db, reg());
    const { token } = await login(db, { email: u.email, password: "Sup3r-Secret-Pass" });
    await revokeAllSessions(db, u.id);
    expect(await validateSessionToken(db, token)).toBeNull();

    const { token: t2 } = await login(db, { email: u.email, password: "Sup3r-Secret-Pass" });
    const admin = await makeUser({ role: "ADMIN" });
    await setUserStatus(db, admin.actor, u.id, "SUSPENDED", "test");
    expect(await validateSessionToken(db, t2)).toBeNull();
    await expect(login(db, { email: u.email, password: "Sup3r-Secret-Pass" })).rejects.toMatchObject({ code: "ACCOUNT_SUSPENDED" });
  });

  it("rejects garbage tokens", async () => {
    expect(await validateSessionToken(db, undefined)).toBeNull();
    expect(await validateSessionToken(db, "short")).toBeNull();
    expect(await validateSessionToken(db, "x".repeat(43))).toBeNull();
  });
});

describe("password reset & change", () => {
  beforeEach(resetDb);

  it("does not reveal whether an account exists", async () => {
    await expect(requestPasswordReset(db, "nobody@example.com")).resolves.toBeUndefined();
    expect(await db.emailOutbox.count()).toBe(0);
  });

  it("resets the password with a single-use token and revokes all sessions", async () => {
    const u = await registerUser(db, reg());
    const { token: sessionToken } = await login(db, { email: u.email, password: "Sup3r-Secret-Pass" });
    const token = (await requestPasswordReset(db, u.email))!;
    const mail = await db.emailOutbox.findFirstOrThrow({ where: { to: u.email, subject: { contains: "mot de passe" } } });
    expect(mail.text).not.toContain(token);
    await resetPassword(db, token, "Brand-New-Pass-42");
    expect(await validateSessionToken(db, sessionToken)).toBeNull();
    await expect(resetPassword(db, token, "Another-Pass-43")).rejects.toMatchObject({ code: "INVALID_TOKEN" });
    await expect(login(db, { email: u.email, password: "Sup3r-Secret-Pass" })).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    await expect(login(db, { email: u.email, password: "Brand-New-Pass-42" })).resolves.toBeTruthy();
  });

  it("changes the password only with the current password and keeps the current session", async () => {
    const u = await registerUser(db, reg());
    const a = await login(db, { email: u.email, password: "Sup3r-Secret-Pass" });
    const b = await login(db, { email: u.email, password: "Sup3r-Secret-Pass" });
    const sA = await validateSessionToken(db, a.token);
    await expect(changePassword(db, { id: u.id }, sA!.id, "wrong", "New-Password-99")).rejects.toMatchObject({ code: "INVALID_PASSWORD" });
    await changePassword(db, { id: u.id }, sA!.id, "Sup3r-Secret-Pass", "New-Password-99");
    expect(await validateSessionToken(db, a.token)).not.toBeNull();
    expect(await validateSessionToken(db, b.token)).toBeNull();
  });
});

describe("two-factor authentication", () => {
  beforeEach(resetDb);

  it("enables TOTP, requires it at login, blocks replays and accepts single-use backup codes", async () => {
    const u = await registerUser(db, reg());
    const setup = await beginTwoFactorSetup(db, u.id);
    expect(setup.qrDataUrl.startsWith("data:image/png;base64,")).toBe(true);
    const stored = await db.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(stored.twoFactorPendingSecret).not.toContain(setup.secret); // encrypted at rest

    await expect(confirmTwoFactorSetup(db, { id: u.id }, "000000")).rejects.toMatchObject({ code: "INVALID_CODE" });
    // use the previous step's code so that the next login can use the current one
    const prevCode = generateTotp(setup.secret, Date.now() - 30_000);
    const { backupCodes } = await confirmTwoFactorSetup(db, { id: u.id }, prevCode);
    expect(backupCodes).toHaveLength(10);

    const res = await login(db, { email: u.email, password: "Sup3r-Secret-Pass" });
    expect(res.twoFactorPending).toBe(true);
    const pending = await validateSessionToken(db, res.token);
    expect(pending?.twoFactorPending).toBe(true);

    await expect(completeTwoFactorLogin(db, pending!.id, prevCode)).rejects.toMatchObject({ code: "INVALID_CODE" }); // replay
    const code = generateTotp(setup.secret);
    await completeTwoFactorLogin(db, pending!.id, code);
    expect((await validateSessionToken(db, res.token))?.twoFactorPending).toBe(false);

    // the same code cannot be reused on another session
    const res2 = await login(db, { email: u.email, password: "Sup3r-Secret-Pass" });
    const s2 = await validateSessionToken(db, res2.token);
    await expect(completeTwoFactorLogin(db, s2!.id, code)).rejects.toMatchObject({ code: "INVALID_CODE" });
    // backup code works once
    await completeTwoFactorLogin(db, s2!.id, backupCodes[0]);
    const res3 = await login(db, { email: u.email, password: "Sup3r-Secret-Pass" });
    const s3 = await validateSessionToken(db, res3.token);
    await expect(completeTwoFactorLogin(db, s3!.id, backupCodes[0])).rejects.toMatchObject({ code: "INVALID_CODE" });

    expect(totpStep()).toBeGreaterThan(0);
  });

  it("disabling 2FA requires password and a valid code", async () => {
    const u = await registerUser(db, reg());
    const setup = await beginTwoFactorSetup(db, u.id);
    const { backupCodes } = await confirmTwoFactorSetup(db, { id: u.id }, generateTotp(setup.secret, Date.now() - 30_000));
    await expect(disableTwoFactor(db, { id: u.id }, "wrong", backupCodes[1])).rejects.toMatchObject({ code: "INVALID_PASSWORD" });
    await disableTwoFactor(db, { id: u.id }, "Sup3r-Secret-Pass", backupCodes[1]);
    const row = await db.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(row.twoFactorEnabled).toBe(false);
    expect(row.twoFactorSecret).toBeNull();
  });
});
