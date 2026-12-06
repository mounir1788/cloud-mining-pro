"use server";

import { db } from "@/lib/db";
import { getRequestMeta } from "@/server/auth/current";
import { submitContactMessage } from "@/server/services/support";
import { run, str, type ActionResult } from "./result";

export async function contactAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { ip } = await getRequestMeta();
    await submitContactMessage(db, { name: str(form, "name"), email: str(form, "email"), subject: str(form, "subject"), message: str(form, "message") }, ip);
    return { ok: true, message: "contact.sent" };
  });
}
