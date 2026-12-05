import type { DbOrTx } from "@/lib/db";

/** Notifications store an i18n key + params so they render in the reader's language. */
export async function notify(db: DbOrTx, userId: string, key: string, params: Record<string, string | number> = {}) {
  await db.notification.create({ data: { userId, key, params } });
}

export async function listNotifications(db: DbOrTx, userId: string, take = 50) {
  return db.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take });
}

export async function unreadCount(db: DbOrTx, userId: string) {
  return db.notification.count({ where: { userId, readAt: null } });
}

export async function markAllRead(db: DbOrTx, userId: string) {
  await db.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
}
