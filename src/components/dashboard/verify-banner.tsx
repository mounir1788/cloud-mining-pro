"use client";

import { MailWarning } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { useI18n } from "@/i18n/client";
import { resendVerificationAction } from "@/server/actions/auth";

export function VerifyEmailBanner({ smtp }: { smtp: boolean }) {
  const { t } = useI18n();
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3" role="status" data-testid="verify-banner">
      <p className="flex items-start gap-2 text-sm text-warning">
        <MailWarning className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{t("auth.verifyBanner")}{!smtp && <span className="block text-xs text-fg/70">{t("auth.mailNotConfigured")}</span>}</span>
      </p>
      <ActionForm action={resendVerificationAction} refreshOnSuccess={false}>
        <SubmitButton size="sm" variant="warning">{t("auth.resend")}</SubmitButton>
      </ActionForm>
    </div>
  );
}
