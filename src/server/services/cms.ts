import { z } from "zod";
import type { Db, DbOrTx } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { writeAudit, type Actor } from "./audit";

export type Locale = "en" | "ar" | "fr";
const suffix = (l: Locale) => (l === "ar" ? "Ar" : l === "fr" ? "Fr" : "En");

// ───────── FAQ ─────────
export const faqSchema = z.object({
  questionEn: z.string().trim().min(3).max(300),
  answerEn: z.string().trim().min(3).max(3000),
  questionAr: z.string().trim().min(3).max(300),
  answerAr: z.string().trim().min(3).max(3000),
  questionFr: z.string().trim().min(3).max(300),
  answerFr: z.string().trim().min(3).max(3000),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
  isPublished: z.boolean().default(true),
});

export async function listPublishedFaqs(db: DbOrTx, locale: Locale) {
  const rows = await db.faq.findMany({ where: { isPublished: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
  const s = suffix(locale);
  return rows.map((r) => ({ id: r.id, question: r[`question${s}`], answer: r[`answer${s}`] }));
}

export async function listAllFaqs(db: DbOrTx) {
  return db.faq.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
}

export async function saveFaq(db: Db, actor: Actor, id: string | null, raw: unknown) {
  const data = faqSchema.parse(raw);
  if (id) {
    const before = await db.faq.findUnique({ where: { id } });
    if (!before) throw new AppError("NOT_FOUND");
    const after = await db.faq.update({ where: { id }, data });
    await writeAudit(db, actor, { action: "faq.update", entityType: "faq", entityId: id, before, after });
    return after;
  }
  const created = await db.faq.create({ data });
  await writeAudit(db, actor, { action: "faq.create", entityType: "faq", entityId: created.id, after: created });
  return created;
}

export async function deleteFaq(db: Db, actor: Actor, id: string) {
  const before = await db.faq.findUnique({ where: { id } });
  if (!before) throw new AppError("NOT_FOUND");
  await db.faq.delete({ where: { id } });
  await writeAudit(db, actor, { action: "faq.delete", entityType: "faq", entityId: id, before });
}

// ───────── Content blocks ─────────
/** Editable website texts. The DEMO notice is intentionally NOT editable. */
export const CONTENT_KEYS = ["home.heroTitle", "home.heroSubtitle", "about.story", "about.mission", "contact.info"] as const;
export type ContentKey = (typeof CONTENT_KEYS)[number];

export async function getContent(db: DbOrTx, locale: Locale): Promise<Partial<Record<ContentKey, string>>> {
  const rows = await db.contentBlock.findMany({ where: { locale } });
  const out: Partial<Record<ContentKey, string>> = {};
  for (const r of rows) if ((CONTENT_KEYS as readonly string[]).includes(r.key) && r.value.trim()) out[r.key as ContentKey] = r.value;
  return out;
}

export async function listContentBlocks(db: DbOrTx) {
  return db.contentBlock.findMany({ orderBy: [{ key: "asc" }, { locale: "asc" }] });
}

export async function saveContentBlock(db: Db, actor: Actor, key: string, locale: string, value: string) {
  if (!(CONTENT_KEYS as readonly string[]).includes(key)) throw new AppError("INVALID_REQUEST");
  if (!["en", "ar", "fr"].includes(locale)) throw new AppError("INVALID_REQUEST");
  const clean = value.trim().slice(0, 4000);
  const before = await db.contentBlock.findUnique({ where: { key_locale: { key, locale } } });
  const after = await db.contentBlock.upsert({
    where: { key_locale: { key, locale } },
    create: { key, locale, value: clean, updatedById: actor.id },
    update: { value: clean, updatedById: actor.id },
  });
  await writeAudit(db, actor, { action: "content.update", entityType: "content_block", entityId: `${key}:${locale}`, before: before?.value, after: clean });
  return after;
}

// ───────── Announcements ─────────
export const announcementSchema = z.object({
  titleEn: z.string().trim().min(2).max(140),
  titleAr: z.string().trim().min(2).max(140),
  titleFr: z.string().trim().min(2).max(140),
  bodyEn: z.string().trim().min(2).max(1000),
  bodyAr: z.string().trim().min(2).max(1000),
  bodyFr: z.string().trim().min(2).max(1000),
  level: z.enum(["INFO", "SUCCESS", "WARNING"]).default("INFO"),
  isActive: z.boolean().default(true),
});

export async function listActiveAnnouncements(db: DbOrTx, locale: Locale) {
  const now = new Date();
  const rows = await db.announcement.findMany({
    where: { isActive: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }] },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
  const s = suffix(locale);
  return rows.map((r) => ({ id: r.id, level: r.level, title: r[`title${s}`], body: r[`body${s}`], createdAt: r.createdAt }));
}

export async function listAllAnnouncements(db: DbOrTx) {
  return db.announcement.findMany({ orderBy: { createdAt: "desc" } });
}

export async function saveAnnouncement(db: Db, actor: Actor, id: string | null, raw: unknown) {
  const data = announcementSchema.parse(raw);
  if (id) {
    const before = await db.announcement.findUnique({ where: { id } });
    if (!before) throw new AppError("NOT_FOUND");
    const after = await db.announcement.update({ where: { id }, data });
    await writeAudit(db, actor, { action: "announcement.update", entityType: "announcement", entityId: id, before, after });
    return after;
  }
  const created = await db.announcement.create({ data: { ...data, createdById: actor.id } });
  await writeAudit(db, actor, { action: "announcement.create", entityType: "announcement", entityId: created.id, after: created });
  return created;
}

export async function deleteAnnouncement(db: Db, actor: Actor, id: string) {
  const before = await db.announcement.findUnique({ where: { id } });
  if (!before) throw new AppError("NOT_FOUND");
  await db.announcement.delete({ where: { id } });
  await writeAudit(db, actor, { action: "announcement.delete", entityType: "announcement", entityId: id, before });
}
