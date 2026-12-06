"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/server/auth/current";
import { createTicket, replyTicket, setTicketStatus } from "@/server/services/support";
import { run, str, type ActionResult } from "./result";

export async function createTicketAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  let id: string | null = null;
  const result = await run(async () => {
    const { actor } = await requireUser();
    const t = await createTicket(db, actor, { subject: str(form, "subject"), message: str(form, "message") });
    id = t.id;
    return { ok: true, message: "support.created" };
  });
  if (id) redirect(`/dashboard/support/${id}`);
  return result;
}

export async function replyTicketAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requireUser();
    await replyTicket(db, actor, str(form, "ticketId"), { message: str(form, "message") }, false);
    return { ok: true };
  });
}

export async function closeTicketAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { actor } = await requireUser();
    await setTicketStatus(db, actor, str(form, "ticketId"), "CLOSED", false);
    return { ok: true, message: "admin.done" };
  });
}
