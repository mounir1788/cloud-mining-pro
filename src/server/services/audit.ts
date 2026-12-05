import type { DbOrTx } from "@/lib/db";
import type { LogLevel } from "@/generated/prisma/enums";

export type Actor = { id: string | null; email?: string | null; ip?: string | null; userAgent?: string | null };
export const SYSTEM_ACTOR: Actor = { id: null, email: "system" };

function toJson(v: unknown) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v, (_k, val) => (typeof val === "bigint" ? val.toString() : val)));
}

/** Append-only audit trail: who did what, with before/after values. */
export async function writeAudit(
  db: DbOrTx,
  actor: Actor,
  entry: { action: string; entityType: string; entityId?: string | null; before?: unknown; after?: unknown },
) {
  await db.auditLog.create({
    data: {
      actorId: actor.id,
      actorEmail: actor.email ?? null,
      ip: actor.ip ?? null,
      userAgent: actor.userAgent?.slice(0, 300) ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      before: toJson(entry.before),
      after: toJson(entry.after),
    },
  });
}

export async function logSystem(db: DbOrTx, level: LogLevel, source: string, message: string, context?: unknown) {
  await db.systemLog.create({ data: { level, source, message: message.slice(0, 2000), context: toJson(context) } });
}
