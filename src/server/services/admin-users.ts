import type { Db, DbOrTx } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { dec, toDb } from "@/lib/money";
import { randomToken } from "@/lib/ids";
import { postLedgerEntry } from "./ledger";
import { revokeAllSessions } from "@/server/auth/sessions";
import { writeAudit, type Actor } from "./audit";
import { notify } from "./notifications";

export async function listUsers(db: DbOrTx, opts: { q?: string; status?: "ACTIVE" | "SUSPENDED"; page?: number; pageSize?: number } = {}) {
  const pageSize = Math.min(opts.pageSize ?? 25, 100);
  const page = Math.max(1, opts.page ?? 1);
  const q = opts.q?.trim().slice(0, 100);
  const where: Prisma.UserWhereInput = {
    ...(opts.status ? { status: opts.status } : {}),
    ...(q ? { OR: [{ email: { contains: q, mode: "insensitive" } }, { profile: { fullName: { contains: q, mode: "insensitive" } } }] } : {}),
  };
  const [items, total] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: pageSize,
      skip: (page - 1) * pageSize,
      select: {
        id: true, email: true, status: true, emailVerifiedAt: true, twoFactorEnabled: true, lastLoginAt: true, createdAt: true,
        role: { select: { name: true } }, profile: { select: { fullName: true, country: true } },
        wallet: { select: { availableBalance: true, lockedBalance: true } },
      },
    }),
    db.user.count({ where }),
  ]);
  return { items, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function getUserDetail(db: DbOrTx, id: string) {
  return db.user.findUnique({
    where: { id },
    select: {
      id: true, email: true, status: true, suspendedReason: true, emailVerifiedAt: true, twoFactorEnabled: true,
      lastLoginAt: true, createdAt: true, failedLoginCount: true, lockedUntil: true,
      role: true, profile: true, wallet: true,
      plans: { orderBy: { activatedAt: "desc" } },
      deposits: { orderBy: { createdAt: "desc" }, take: 20 },
      withdrawals: { orderBy: { createdAt: "desc" }, take: 20 },
      ledgerEntries: { orderBy: { seq: "desc" }, take: 50 },
      sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" }, select: { id: true, ip: true, userAgent: true, lastSeenAt: true } },
    },
  });
}

export async function setUserStatus(db: Db, admin: Actor & { id: string }, userId: string, status: "ACTIVE" | "SUSPENDED", reason?: string) {
  if (userId === admin.id) throw new AppError("CANNOT_MODIFY_SELF");
  const before = await db.user.findUnique({ where: { id: userId }, select: { status: true, suspendedReason: true } });
  if (!before) throw new AppError("NOT_FOUND");
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { status, suspendedReason: status === "SUSPENDED" ? reason?.slice(0, 300) ?? null : null } });
    if (status === "SUSPENDED") await revokeAllSessions(tx, userId);
    await writeAudit(tx, admin, { action: status === "SUSPENDED" ? "user.suspend" : "user.reactivate", entityType: "user", entityId: userId, before, after: { status, reason } });
  });
}

export async function setUserRole(db: Db, admin: Actor & { id: string }, userId: string, roleName: "USER" | "SUPPORT" | "ADMIN") {
  if (userId === admin.id) throw new AppError("CANNOT_MODIFY_SELF");
  const role = await db.role.findUnique({ where: { name: roleName } });
  if (!role) throw new AppError("NOT_FOUND");
  const before = await db.user.findUnique({ where: { id: userId }, include: { role: true } });
  if (!before) throw new AppError("NOT_FOUND");
  await db.user.update({ where: { id: userId }, data: { roleId: role.id } });
  await revokeAllSessions(db, userId); // force re-login with new privileges
  await writeAudit(db, admin, { action: "user.role_change", entityType: "user", entityId: userId, before: { role: before.role.name }, after: { role: roleName } });
}

export async function markEmailVerified(db: Db, admin: Actor, userId: string) {
  const u = await db.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
  await writeAudit(db, admin, { action: "user.verify_email_manual", entityType: "user", entityId: u.id });
}

/** Manual correction of a demo balance — always through the ledger, always audited. */
export async function adjustBalance(db: Db, admin: Actor & { id: string }, userId: string, amountRaw: string, reason: string) {
  const s = amountRaw.trim();
  if (!/^-?\d{1,12}(\.\d{1,8})?$/.test(s)) throw new AppError("INVALID_AMOUNT");
  const amount = dec(s);
  if (amount.isZero()) throw new AppError("INVALID_AMOUNT");
  const why = reason.trim().slice(0, 300);
  if (why.length < 3) throw new AppError("REASON_REQUIRED");
  return db.$transaction(async (tx) => {
    const { entry } = await postLedgerEntry(tx, {
      userId,
      type: "ADMIN_ADJUSTMENT",
      amount,
      idempotencyKey: `adjust:${userId}:${randomToken(12)}`,
      referenceType: "admin",
      referenceId: admin.id,
      description: `Admin adjustment (simulated): ${why}`,
      createdById: admin.id,
    });
    await notify(tx, userId, "notif.balanceAdjusted", { amount: toDb(amount) });
    await writeAudit(tx, admin, { action: "wallet.adjust", entityType: "virtual_wallet", entityId: userId, before: { balance: entry.balanceBefore.toString() }, after: { balance: entry.balanceAfter.toString(), amount: toDb(amount), reason: why } });
    return entry;
  });
}
