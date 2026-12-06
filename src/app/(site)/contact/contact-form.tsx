"use client";

import { Send } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { TextField, TextAreaField } from "@/components/forms/fields";
import { useI18n } from "@/i18n/client";
import { contactAction } from "@/server/actions/public";

export function ContactForm({ defaultName, defaultEmail }: { defaultName?: string; defaultEmail?: string }) {
  const { t } = useI18n();
  return (
    <ActionForm action={contactAction} resetOnSuccess refreshOnSuccess={false} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="name" label={t("contact.nameLabel")} autoComplete="name" required maxLength={80} defaultValue={defaultName} />
        <TextField name="email" type="email" label={t("common.email")} autoComplete="email" required maxLength={254} defaultValue={defaultEmail} />
      </div>
      <TextField name="subject" label={t("contact.subjectLabel")} required maxLength={120} />
      <TextAreaField name="message" label={t("contact.messageLabel")} rows={6} required maxLength={4000} />
      <SubmitButton className="justify-self-start"><Send className="rtl:-scale-x-100" />{t("contact.send")}</SubmitButton>
    </ActionForm>
  );
}
