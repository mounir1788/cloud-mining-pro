"use client";

import { useState } from "react";
import { KeyRound, Save, ShieldCheck, ShieldOff, LogOut, Copy, Check } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { TextField, SelectField } from "@/components/forms/fields";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import { LOCALES, LOCALE_LABELS } from "@/i18n/config";
import {
  beginTwoFactorAction, changePasswordAction, confirmTwoFactorAction, disableTwoFactorAction,
  revokeOtherSessionsAction, revokeSessionAction, updateProfileAction,
} from "@/server/actions/account";

export function ProfileForm({ profile }: { profile: { fullName: string; country: string; phone: string; locale: string } }) {
  const { t } = useI18n();
  return (
    <ActionForm action={updateProfileAction} className="grid gap-4">
      <TextField name="fullName" label={t("auth.fullName")} defaultValue={profile.fullName} required minLength={2} maxLength={80} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="country" label={`${t("auth.country")} (${t("common.optional")})`} defaultValue={profile.country} maxLength={60} />
        <TextField name="phone" type="tel" label={`${t("settings.phone")} (${t("common.optional")})`} defaultValue={profile.phone} maxLength={30} />
      </div>
      <SelectField name="locale" label={t("auth.preferredLanguage")} defaultValue={profile.locale}>
        {LOCALES.map((l) => <option key={l} value={l}>{LOCALE_LABELS[l]}</option>)}
      </SelectField>
      <SubmitButton className="justify-self-start"><Save />{t("common.save")}</SubmitButton>
    </ActionForm>
  );
}

export function ChangePasswordForm() {
  const { t } = useI18n();
  return (
    <ActionForm action={changePasswordAction} resetOnSuccess className="grid gap-4">
      <TextField name="currentPassword" type="password" label={t("settings.currentPassword")} autoComplete="current-password" required maxLength={128} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="newPassword" type="password" label={t("settings.newPassword")} autoComplete="new-password" required minLength={10} maxLength={128} hint={t("auth.passwordHint")} />
        <TextField name="confirmPassword" type="password" label={t("auth.confirmPassword")} autoComplete="new-password" required maxLength={128} />
      </div>
      <SubmitButton className="justify-self-start"><KeyRound />{t("settings.changePassword")}</SubmitButton>
    </ActionForm>
  );
}

function CopyButton({ text }: { text: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <Button type="button" size="sm" variant="ghost" onClick={async () => { await navigator.clipboard?.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
      {copied ? <Check /> : <Copy />}{copied ? t("common.copied") : t("common.copy")}
    </Button>
  );
}

export function TwoFactorSection({ enabled }: { enabled: boolean }) {
  const { t } = useI18n();
  const [setup, setSetup] = useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);

  if (codes) {
    return (
      <div className="grid gap-4" data-testid="backup-codes">
        <Alert tone="success" title={t("settings.enabled2fa")}>{t("settings.backupHint")}</Alert>
        <div>
          <div className="mb-2 flex items-center justify-between"><p className="text-sm font-semibold text-fg">{t("settings.backupCodes")}</p><CopyButton text={codes.join("\n")} /></div>
          <ul className="grid grid-cols-2 gap-2 rounded-xl bg-surface-2 p-4 sm:grid-cols-5">
            {codes.map((c) => <li key={c} className="num text-center text-sm text-fg">{c}</li>)}
          </ul>
        </div>
      </div>
    );
  }

  if (enabled) {
    return (
      <div className="grid gap-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-accent-strong"><ShieldCheck className="size-4" aria-hidden />{t("settings.twoFactorOn")}</p>
        <ActionForm action={disableTwoFactorAction} resetOnSuccess className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <TextField name="password" type="password" label={t("common.password")} autoComplete="current-password" required maxLength={128} />
          <TextField name="code" label={t("auth.code")} autoComplete="one-time-code" required maxLength={9} />
          <SubmitButton variant="danger"><ShieldOff />{t("settings.disable2fa")}</SubmitButton>
        </ActionForm>
      </div>
    );
  }

  if (!setup) {
    return (
      <div className="grid gap-4">
        <p className="text-sm text-muted">{t("settings.twoFactorIntro")}</p>
        <ActionForm action={beginTwoFactorAction} refreshOnSuccess={false} toastOnSuccess={false} onResult={(r) => r.ok && r.data && setSetup(r.data)}>
          <SubmitButton data-testid="enable-2fa"><ShieldCheck />{t("settings.enable2fa")}</SubmitButton>
        </ActionForm>
      </div>
    );
  }

  return (
    <div className="grid gap-5" data-testid="2fa-setup">
      <p className="text-sm text-muted">{t("settings.scanQr")}</p>
      <div className="flex flex-wrap items-center gap-5">
        {/* eslint-disable-next-line @next/next/no-img-element -- data URL generated server-side */}
        <img src={setup.qrDataUrl} alt="TOTP QR code" width={180} height={180} className="rounded-xl bg-white p-2" />
        <div className="min-w-0">
          <p className="mb-1 text-xs text-subtle">Secret</p>
          <p className="num break-all rounded-lg bg-surface-2 px-3 py-2 text-sm text-fg" data-testid="totp-secret">{setup.secret}</p>
          <CopyButton text={setup.secret} />
        </div>
      </div>
      <p className="text-sm text-muted">{t("settings.enterCode")}</p>
      <ActionForm action={confirmTwoFactorAction} onResult={(r) => r.ok && r.data && setCodes(r.data.backupCodes)} className="flex flex-wrap items-end gap-3">
        <TextField name="code" label={t("auth.code")} inputMode="numeric" autoComplete="one-time-code" required maxLength={6} className="w-40 [&_input]:text-center [&_input]:font-mono [&_input]:tracking-[0.25em]" />
        <SubmitButton>{t("auth.verify")}</SubmitButton>
      </ActionForm>
    </div>
  );
}

export function RevokeSessionButton({ sessionId }: { sessionId: string }) {
  const { t } = useI18n();
  return (
    <ActionForm action={revokeSessionAction}>
      <input type="hidden" name="sessionId" value={sessionId} />
      <SubmitButton size="sm" variant="ghost">{t("settings.revoke")}</SubmitButton>
    </ActionForm>
  );
}

export function RevokeOthersButton() {
  const { t } = useI18n();
  return (
    <ActionForm action={revokeOtherSessionsAction} confirmMessage={t("admin.confirmAction")}>
      <SubmitButton size="sm" variant="outline"><LogOut className="rtl:-scale-x-100" />{t("settings.revokeOthers")}</SubmitButton>
    </ActionForm>
  );
}
