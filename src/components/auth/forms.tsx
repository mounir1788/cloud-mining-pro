"use client";

import Link from "next/link";
import { useState } from "react";
import { LogIn, UserPlus, KeyRound, Mail, ShieldCheck } from "lucide-react";
import { ActionForm, SubmitButton, useFieldError } from "@/components/forms/action-form";
import { TextField, SelectField } from "@/components/forms/fields";
import { Checkbox, FieldError } from "@/components/ui/form-controls";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import { LOCALES, LOCALE_LABELS } from "@/i18n/config";
import { richText } from "@/components/rich-text";
import {
  forgotPasswordAction, loginAction, registerAction, resetPasswordAction, twoFactorLoginAction,
} from "@/server/actions/auth";

export function LoginForm({ next }: { next?: string }) {
  const { t } = useI18n();
  return (
    <ActionForm action={loginAction} refreshOnSuccess={false} className="grid gap-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <TextField name="email" type="email" label={t("common.email")} autoComplete="email" required autoFocus maxLength={254} />
      <div>
        <TextField name="password" type="password" label={t("common.password")} autoComplete="current-password" required maxLength={128} />
        <div className="mt-2 text-end">
          <Link href="/forgot-password" className="text-xs font-medium text-accent-strong hover:underline">{t("auth.forgot")}</Link>
        </div>
      </div>
      <SubmitButton className="w-full" size="lg"><LogIn className="rtl:-scale-x-100" />{t("auth.submitLogin")}</SubmitButton>
    </ActionForm>
  );
}

export function TwoFactorForm({ next }: { next?: string }) {
  const { t } = useI18n();
  return (
    <ActionForm action={twoFactorLoginAction} refreshOnSuccess={false} className="grid gap-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <TextField name="code" label={t("auth.code")} inputMode="text" autoComplete="one-time-code" required autoFocus maxLength={9} className="[&_input]:font-mono [&_input]:text-center [&_input]:text-lg [&_input]:tracking-[0.3em]" placeholder="123456" />
      <SubmitButton className="w-full" size="lg"><ShieldCheck />{t("auth.verify")}</SubmitButton>
    </ActionForm>
  );
}

function TermsCheckbox() {
  const { t } = useI18n();
  const error = useFieldError("acceptTerms");
  const label = richText(t("auth.acceptTerms"), {
    terms: <Link href="/terms" target="_blank" className="font-medium text-accent-strong hover:underline">{t("nav.terms")}</Link>,
    privacy: <Link href="/privacy" target="_blank" className="font-medium text-accent-strong hover:underline">{t("nav.privacy")}</Link>,
  });
  return (
    <div>
      <label className="flex items-start gap-3 rounded-xl border border-demo/30 bg-demo/5 p-3 text-sm text-fg/90">
        <Checkbox name="acceptTerms" required className="mt-0.5 shrink-0" aria-invalid={!!error} data-testid="accept-terms" />
        <span>{label}</span>
      </label>
      <FieldError>{error ? t("errors.VALIDATION") : undefined}</FieldError>
    </div>
  );
}

export function RegisterForm() {
  const { t, locale } = useI18n();
  return (
    <ActionForm action={registerAction} refreshOnSuccess={false} className="grid gap-4">
      <TextField name="fullName" label={t("auth.fullName")} autoComplete="name" required minLength={2} maxLength={80} />
      <TextField name="email" type="email" label={t("common.email")} autoComplete="email" required maxLength={254} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="password" type="password" label={t("common.password")} autoComplete="new-password" required minLength={10} maxLength={128} hint={t("auth.passwordHint")} />
        <TextField name="confirmPassword" type="password" label={t("auth.confirmPassword")} autoComplete="new-password" required maxLength={128} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="country" label={`${t("auth.country")} (${t("common.optional")})`} autoComplete="country-name" maxLength={60} />
        <SelectField name="locale" label={t("auth.preferredLanguage")} defaultValue={locale}>
          {LOCALES.map((l) => <option key={l} value={l}>{LOCALE_LABELS[l]}</option>)}
        </SelectField>
      </div>
      <TermsCheckbox />
      <SubmitButton className="w-full" size="lg"><UserPlus />{t("auth.submitRegister")}</SubmitButton>
    </ActionForm>
  );
}

export function ForgotPasswordForm() {
  const { t } = useI18n();
  const [sent, setSent] = useState(false);
  if (sent) return <Alert tone="success">{t("auth.forgotSent")}</Alert>;
  return (
    <ActionForm action={forgotPasswordAction} refreshOnSuccess={false} toastOnSuccess={false} onResult={(r) => r.ok && setSent(true)} className="grid gap-4">
      <TextField name="email" type="email" label={t("common.email")} autoComplete="email" required autoFocus maxLength={254} />
      <SubmitButton className="w-full" size="lg"><Mail />{t("auth.forgotSubmit")}</SubmitButton>
    </ActionForm>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  if (done) {
    return (
      <div className="grid gap-4">
        <Alert tone="success">{t("auth.resetDone")}</Alert>
        <Button asChild size="lg"><Link href="/login">{t("auth.goToLogin")}</Link></Button>
      </div>
    );
  }
  return (
    <ActionForm action={resetPasswordAction} refreshOnSuccess={false} toastOnSuccess={false} onResult={(r) => r.ok && setDone(true)} className="grid gap-4">
      <input type="hidden" name="token" value={token} />
      <TextField name="password" type="password" label={t("settings.newPassword")} autoComplete="new-password" required minLength={10} maxLength={128} hint={t("auth.passwordHint")} />
      <TextField name="confirmPassword" type="password" label={t("auth.confirmPassword")} autoComplete="new-password" required maxLength={128} />
      <SubmitButton className="w-full" size="lg"><KeyRound />{t("auth.resetSubmit")}</SubmitButton>
    </ActionForm>
  );
}
