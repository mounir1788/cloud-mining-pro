import type { DbOrTx } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/ids";

export const SESSION_COOKIE = "cmp_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

export type SessionMeta = { ip?: string | null; userAgent?: string | null };

/** Opaque 256-bit token for the cookie; only its SHA-256 is stored. */
export async function createSession(db: DbOrTx, userId: string, meta: SessionMeta & { twoFactorPending?: boolean } = {}) {
  const token = randomToken(32);
  const session = await db.session.create({
    data: {
      id: sha256(token),
      userId,
      twoFactorPending: meta.twoFactorPending ?? false,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });
  return { token, session };
}

export async function validateSessionToken(db: DbOrTx, token: string | undefined | null) {
  if (!token || token.length < 20 || token.length > 100) return null;
  const session = await db.session.findUnique({
    where: { id: sha256(token) },
    include: { user: { include: { role: true, profile: true } } },
  });
  if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) return null;
  if (session.user.status !== "ACTIVE") return null;
  if (Date.now() - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await db.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
  }
  return session;
}

export type ValidSession = NonNullable<Awaited<ReturnType<typeof validateSessionToken>>>;

export async function revokeSession(db: DbOrTx, sessionId: string, userId?: string) {
  await db.session.updateMany({ where: { id: sessionId, ...(userId ? { userId } : {}), revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function revokeAllSessions(db: DbOrTx, userId: string, exceptSessionId?: string) {
  await db.session.updateMany({
    where: { userId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
    data: { revokedAt: new Date() },
  });
}

export async function listActiveSessions(db: DbOrTx, userId: string) {
  return db.session.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
    select: { id: true, ip: true, userAgent: true, createdAt: true, lastSeenAt: true, twoFactorPending: true },
  });
}
