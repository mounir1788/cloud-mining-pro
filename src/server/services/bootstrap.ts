import type { Db } from "@/lib/db";
import { hashPassword } from "@/server/auth/password";
import { passwordSchema, emailSchema } from "@/server/validation";
import { createWallet } from "./ledger";
import { writeAudit, SYSTEM_ACTOR } from "./audit";

export const ROLES = [
  { name: "USER", description: "Platform user (simulation participant)" },
  { name: "SUPPORT", description: "Support staff: tickets and contact messages" },
  { name: "ADMIN", description: "Full administration of the simulation environment" },
] as const;

export async function ensureRoles(db: Db) {
  for (const r of ROLES) await db.role.upsert({ where: { name: r.name }, create: r, update: { description: r.description } });
}

/** Creates (or promotes) an administrator account. Used by the seed and `npm run admin:create`. */
export async function ensureAdmin(db: Db, emailRaw: string, password: string, fullName = "Platform Administrator") {
  const email = emailSchema.parse(emailRaw);
  passwordSchema.parse(password);
  await ensureRoles(db);
  const adminRole = await db.role.findUniqueOrThrow({ where: { name: "ADMIN" } });
  const existing = await db.user.findUnique({ where: { email } });
  if (existing) {
    await db.user.update({ where: { id: existing.id }, data: { roleId: adminRole.id, status: "ACTIVE" } });
    await writeAudit(db, SYSTEM_ACTOR, { action: "admin.promote", entityType: "user", entityId: existing.id, after: { role: "ADMIN" } });
    return { id: existing.id, created: false };
  }
  const user = await db.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: {
        email,
        passwordHash: await hashPassword(password),
        roleId: adminRole.id,
        emailVerifiedAt: new Date(),
        profile: { create: { fullName, locale: "en" } },
      },
    });
    await createWallet(tx, u.id);
    await writeAudit(tx, SYSTEM_ACTOR, { action: "admin.create", entityType: "user", entityId: u.id, after: { email } });
    return u;
  });
  return { id: user.id, created: true };
}
