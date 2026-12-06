import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { SESSION_COOKIE, SESSION_TTL_MS, validateSessionToken } from "./sessions";
import { can, type Permission } from "./rbac";
import { getSetting } from "@/server/services/settings";
import type { Actor } from "@/server/services/audit";

/** Session for the current request (memoized per request). */
export const getSession = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return validateSessionToken(db, token);
});

export async function getRequestMeta() {
  const h = await headers();
  const xff = h.get("x-forwarded-for");
  const parts = xff ? xff.split(",").map((s) => s.trim()).filter(Boolean) : [];
  // Behind a trusted reverse proxy (TRUST_PROXY=true) the proxy appends the real client IP last.
  // Otherwise use the first hop reported to Next.js.
  const ip = (process.env.TRUST_PROXY === "true" ? parts.at(-1) : parts[0]) ?? h.get("x-real-ip") ?? "direct";
  return { ip: ip.slice(0, 64), userAgent: (h.get("user-agent") ?? "").slice(0, 300) };
}

/** Logged-in user (2FA completed) or null — for public pages. */
export async function getCurrentUser() {
  const s = await getSession();
  if (!s || s.twoFactorPending) return null;
  return s.user;
}

export type AuthContext = {
  session: NonNullable<Awaited<ReturnType<typeof getSession>>>;
  user: NonNullable<Awaited<ReturnType<typeof getSession>>>["user"];
  actor: Actor & { id: string };
};

export async function requireUser(): Promise<AuthContext> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.twoFactorPending) redirect("/login/2fa");
  const meta = await getRequestMeta();
  return { session, user: session.user, actor: { id: session.user.id, email: session.user.email, ...meta } };
}

/** Server-side authorization: never rely on hidden UI alone. */
export async function requirePermission(permission: Permission): Promise<AuthContext> {
  const ctx = await requireUser();
  if (!can(ctx.user.role.name, permission)) redirect("/dashboard");
  if (permission.startsWith("admin:") || permission === "support:manage") {
    const mustHave2fa = await getSetting(db, "security.adminRequire2fa");
    if (mustHave2fa && !ctx.user.twoFactorEnabled) redirect("/dashboard/settings?require2fa=1");
  }
  return ctx;
}

export async function setSessionCookie(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: (process.env.APP_URL ?? "").startsWith("https://"),
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}
