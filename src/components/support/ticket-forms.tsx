"use client";

import { Send, Plus, XCircle } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { TextField, TextAreaField, SelectField } from "@/components/forms/fields";
import { useI18n } from "@/i18n/client";
import type { ActionResult } from "@/server/actions/result";

type Action = (prev: ActionResult, form: FormData) => Promise<ActionResult>;

export function NewTicketForm({ action }: { action: Action }) {
  const { t } = useI18n();
  return (
    <ActionForm action={action} className="grid gap-4" toastOnSuccess={false}>
      <TextField name="subject" label={t("support.subject")} required minLength={3} maxLength={120} />
      <TextAreaField name="message" label={t("support.message")} rows={5} required minLength={5} maxLength={4000} />
      <SubmitButton className="justify-self-start"><Plus />{t("support.create")}</SubmitButton>
    </ActionForm>
  );
}

export function ReplyForm({ action, ticketId }: { action: Action; ticketId: string }) {
  const { t } = useI18n();
  return (
    <ActionForm action={action} resetOnSuccess toastOnSuccess={false} className="grid gap-3">
      <input type="hidden" name="ticketId" value={ticketId} />
      <TextAreaField name="message" label={t("support.reply")} rows={4} required maxLength={4000} />
      <SubmitButton className="justify-self-start" data-testid="reply-submit"><Send className="rtl:-scale-x-100" />{t("support.send")}</SubmitButton>
    </ActionForm>
  );
}

export function TicketStatusForm({ action, ticketId, statuses, current }: { action: Action; ticketId: string; statuses?: string[]; current?: string }) {
  const { t } = useI18n();
  if (!statuses) {
    return (
      <ActionForm action={action} confirmMessage={t("admin.confirmAction")}>
        <input type="hidden" name="ticketId" value={ticketId} />
        <SubmitButton size="sm" variant="outline"><XCircle />{t("support.closeTicket")}</SubmitButton>
      </ActionForm>
    );
  }
  return (
    <ActionForm action={action} className="flex items-end gap-2">
      <input type="hidden" name="ticketId" value={ticketId} />
      <SelectField name="status" label={t("common.status")} defaultValue={current} className="[&_select]:h-9">
        {statuses.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
      </SelectField>
      <SubmitButton size="sm" variant="secondary" className="h-9">{t("common.save")}</SubmitButton>
    </ActionForm>
  );
}
