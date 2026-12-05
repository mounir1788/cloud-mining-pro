import type { Db, DbOrTx } from "@/lib/db";
import type { TicketStatus } from "@/generated/prisma/enums";
import { AppError } from "@/lib/errors";
import { ticketSchema, replySchema, contactSchema } from "@/server/validation";
import { enforceRateLimit } from "./rate-limit";
import { writeAudit, type Actor } from "./audit";
import { notify } from "./notifications";

export async function createTicket(db: Db, actor: Actor & { id: string }, raw: unknown) {
  const input = ticketSchema.parse(raw);
  await enforceRateLimit(db, `ticket:${actor.id}`, 5, 3600);
  return db.$transaction(async (tx) => {
    const ticket = await tx.supportTicket.create({
      data: { userId: actor.id, subject: input.subject, messages: { create: { authorId: actor.id, body: input.message } } },
    });
    await writeAudit(tx, actor, { action: "ticket.create", entityType: "support_ticket", entityId: ticket.id });
    return ticket;
  });
}

/** Reply by the ticket owner or by staff (isStaff decides the new status). */
export async function replyTicket(db: Db, actor: Actor & { id: string }, ticketId: string, raw: unknown, isStaff: boolean) {
  const input = replySchema.parse(raw);
  await enforceRateLimit(db, `ticket-reply:${actor.id}`, 30, 3600);
  const ticket = await db.supportTicket.findUnique({ where: { id: ticketId } });
  if (!ticket || (!isStaff && ticket.userId !== actor.id)) throw new AppError("NOT_FOUND");
  if (ticket.status === "CLOSED" && !isStaff) throw new AppError("TICKET_CLOSED");
  await db.$transaction(async (tx) => {
    await tx.supportMessage.create({ data: { ticketId, authorId: actor.id, isStaff, body: input.message } });
    await tx.supportTicket.update({ where: { id: ticketId }, data: { status: isStaff ? "ANSWERED" : "OPEN" } });
    if (isStaff) await notify(tx, ticket.userId, "notif.ticketReplied", { subject: ticket.subject });
    await writeAudit(tx, actor, { action: isStaff ? "ticket.staff_reply" : "ticket.reply", entityType: "support_ticket", entityId: ticketId });
  });
}

export async function setTicketStatus(db: Db, actor: Actor & { id: string }, ticketId: string, status: TicketStatus, isStaff: boolean) {
  const ticket = await db.supportTicket.findUnique({ where: { id: ticketId } });
  if (!ticket || (!isStaff && ticket.userId !== actor.id)) throw new AppError("NOT_FOUND");
  if (!isStaff && status !== "CLOSED") throw new AppError("FORBIDDEN");
  await db.supportTicket.update({ where: { id: ticketId }, data: { status } });
  await writeAudit(db, actor, { action: "ticket.status", entityType: "support_ticket", entityId: ticketId, before: { status: ticket.status }, after: { status } });
}

export async function listUserTickets(db: DbOrTx, userId: string) {
  return db.supportTicket.findMany({ where: { userId }, orderBy: { updatedAt: "desc" }, include: { _count: { select: { messages: true } } } });
}

export async function getTicket(db: DbOrTx, ticketId: string, userId?: string) {
  const ticket = await db.supportTicket.findUnique({
    where: { id: ticketId },
    include: { messages: { orderBy: { createdAt: "asc" }, include: { author: { select: { email: true, profile: { select: { fullName: true } } } } } }, user: { select: { email: true } } },
  });
  if (!ticket || (userId && ticket.userId !== userId)) return null;
  return ticket;
}

export async function listTickets(db: DbOrTx, status?: TicketStatus) {
  return db.supportTicket.findMany({
    where: status ? { status } : {},
    orderBy: { updatedAt: "desc" },
    take: 200,
    include: { user: { select: { email: true } }, _count: { select: { messages: true } } },
  });
}

export async function submitContactMessage(db: Db, raw: unknown, ip?: string | null) {
  const input = contactSchema.parse(raw);
  await enforceRateLimit(db, `contact:${ip ?? "unknown"}`, 5, 3600);
  return db.contactMessage.create({ data: { ...input, ip: ip ?? null } });
}

export async function listContactMessages(db: DbOrTx) {
  return db.contactMessage.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
}

export async function markContactHandled(db: Db, actor: Actor, id: string) {
  await db.contactMessage.update({ where: { id }, data: { handled: true } });
  await writeAudit(db, actor, { action: "contact.handled", entityType: "contact_message", entityId: id });
}
