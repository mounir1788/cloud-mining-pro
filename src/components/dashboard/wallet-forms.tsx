"use client";

import { useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, CheckCircle2, Clock, Cpu, ExternalLink, ShieldAlert } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { TextField, SelectField } from "@/components/forms/fields";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/i18n/client";
import { formatNumber } from "@/i18n/format";
import type { Locale } from "@/i18n/config";
import { activatePlanAction, depositAction, withdrawAction, type DepositResultData } from "@/server/actions/wallet";

const AMOUNT_PROPS = { inputMode: "decimal" as const, autoComplete: "off", placeholder: "100.00", pattern: "^\\d{1,12}(\\.\\d{1,2})?$", maxLength: 15 };

export function DepositForm({ methods }: { methods: string[] }) {
  const { t, usdt, dateTime } = useI18n();
  const [receipt, setReceipt] = useState<DepositResultData | null>(null);
  return (
    <div className="grid gap-5">
      <ActionForm action={depositAction} resetOnSuccess onResult={(r) => r.ok && r.data && setReceipt(r.data)} className="grid gap-4">
        <TextField name="amount" label={t("deposit.amount")} required className="[&_input]:font-mono" {...AMOUNT_PROPS} />
        <SelectField name="method" label={t("deposit.method")} defaultValue={methods[0]}>
          {methods.map((m) => <option key={m} value={m}>{t(`deposit.${m}`)}</option>)}
        </SelectField>
        <p className="flex gap-2 rounded-lg bg-demo/10 p-3 text-xs font-semibold text-demo"><ShieldAlert className="size-4 shrink-0" aria-hidden />{t("demo.txNotice")}</p>
        <SubmitButton size="lg" data-testid="deposit-submit"><ArrowDownToLine />{t("deposit.submit")}</SubmitButton>
      </ActionForm>

      {receipt && (
        <div className="rounded-2xl border border-accent/40 bg-surface-2 p-5" data-testid="deposit-receipt" role="status">
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-semibold text-fg">
              {receipt.status === "CONFIRMED" ? <CheckCircle2 className="size-5 text-accent" aria-hidden /> : <Clock className="size-5 text-warning" aria-hidden />}
              {t("deposit.confirmTitle")}
            </p>
            <Badge tone="demo">{t("demo.short")}</Badge>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted">{t("common.reference")}</dt><dd className="num text-end text-fg">{receipt.txId}</dd>
            <dt className="text-muted">{t("common.amount")}</dt><dd className="num text-end font-semibold text-fg">{usdt(receipt.amount)}</dd>
            <dt className="text-muted">{t("common.method")}</dt><dd className="text-end text-fg">{t(`deposit.${receipt.method}`)}</dd>
            <dt className="text-muted">{t("common.status")}</dt><dd className="text-end text-fg">{t(`status.${receipt.status}`)}</dd>
            <dt className="text-muted">{t("common.date")}</dt><dd className="text-end text-xs text-fg">{dateTime(receipt.createdAt)}</dd>
          </dl>
          <p className="mt-4 rounded-lg border border-demo/40 bg-demo/10 p-3 text-sm font-bold text-demo" data-testid="sim-notice">{t("demo.txNotice")}</p>
        </div>
      )}
    </div>
  );
}

export function WithdrawForm({ methods }: { methods: string[] }) {
  const { t } = useI18n();
  return (
    <ActionForm action={withdrawAction} resetOnSuccess className="grid gap-4">
      <TextField name="amount" label={t("withdraw.amount")} required className="[&_input]:font-mono" {...AMOUNT_PROPS} />
      <SelectField name="method" label={t("withdraw.method")} defaultValue={methods[0]}>
        {methods.map((m) => <option key={m} value={m}>{t(`withdraw.${m}`)}</option>)}
      </SelectField>
      <TextField name="destinationLabel" label={`${t("withdraw.label")} (${t("common.optional")})`} placeholder={t("withdraw.labelPlaceholder")} maxLength={60} />
      <p className="flex gap-2 rounded-lg bg-demo/10 p-3 text-xs font-semibold text-demo"><ShieldAlert className="size-4 shrink-0" aria-hidden />{t("withdraw.notice")} {t("demo.txNotice")}</p>
      <SubmitButton size="lg" data-testid="withdraw-submit"><ArrowUpFromLine />{t("withdraw.submit")}</SubmitButton>
    </ActionForm>
  );
}

export function ActivatePlanButton({ planId, planName, price, featured }: { planId: string; planName: string; price: string; featured: boolean }) {
  const { t, usdt } = useI18n();
  return (
    <ActionForm action={activatePlanAction} confirmMessage={t("plans.activateConfirm", { plan: planName, price: usdt(price) })}>
      <input type="hidden" name="planId" value={planId} />
      <SubmitButton className="w-full" variant={featured ? "default" : "secondary"} data-testid={`activate-${planName}`}><Cpu />{t("plans.activate")}</SubmitButton>
    </ActionForm>
  );
}

/**
 * Live mode deposit: the server creates a gateway invoice; the customer is sent to the
 * gateway's hosted payment page. The balance is credited only after the gateway's signed
 * notification confirms the payment.
 */
export function GatewayDepositForm({ enabled }: { enabled: boolean }) {
  const { t } = useI18n();
  const [url, setUrl] = useState<string | null>(null);
  return (
    <div className="grid gap-4">
      <ActionForm
        action={depositAction}
        resetOnSuccess
        toastOnSuccess={false}
        onResult={(r) => {
          if (r.ok && r.data?.paymentUrl) {
            setUrl(r.data.paymentUrl);
            window.location.assign(r.data.paymentUrl);
          }
        }}
        className="grid gap-4"
      >
        <TextField name="amount" label={t("deposit.amount")} required disabled={!enabled} className="[&_input]:font-mono" {...AMOUNT_PROPS} />
        <p className="flex gap-2 rounded-lg bg-surface-2 p-3 text-xs text-muted"><ShieldAlert className="size-4 shrink-0" aria-hidden />{t("demo.txNotice")}</p>
        <SubmitButton size="lg" data-testid="deposit-submit" disabled={!enabled}><ArrowDownToLine />{t("deposit.submit")}</SubmitButton>
      </ActionForm>
      {url && (
        <a href={url} rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-semibold text-accent-strong hover:underline" data-testid="payment-link">
          <ExternalLink className="size-4" aria-hidden />{t("deposit.openPayment")}
        </a>
      )}
    </div>
  );
}

/** Display-only conversion preview; the server computes the real amount with decimals. */
function dzdPreview(value: string, rate: string, locale: Locale): string | null {
  const n = Number(value.replace(/[\s\u00a0]/g, "").replace(",", "."));
  const r = Number(rate);
  if (!Number.isFinite(n) || n <= 0 || !Number.isFinite(r) || r <= 0) return null;
  return formatNumber(Math.floor(n * r * 100) / 100, locale);
}

/**
 * Live mode withdrawal: USDT (BEP20) to the customer's own address, or Algerian dinars to his BaridiMob
 * (Algérie Poste) account. An operator pays it and records the real transfer reference.
 */
export function LiveWithdrawForm({ baridimob, rate }: { baridimob: boolean; rate: string }) {
  const { t, locale } = useI18n();
  const [method, setMethod] = useState<"CRYPTO_ADDRESS" | "BARIDIMOB">("CRYPTO_ADDRESS");
  const [amount, setAmount] = useState("");
  const dzd = method === "BARIDIMOB" ? dzdPreview(amount, rate, locale) : null;
  return (
    <ActionForm action={withdrawAction} resetOnSuccess className="grid gap-4">
      <SelectField name="method" label={t("withdraw.method")} value={method} onChange={(e) => setMethod(e.target.value as typeof method)} data-testid="withdraw-method">
        <option value="CRYPTO_ADDRESS">{t("withdraw.CRYPTO_ADDRESS")}</option>
        {baridimob && <option value="BARIDIMOB">{t("withdraw.BARIDIMOB")}</option>}
      </SelectField>
      <TextField name="amount" label={t("withdraw.amount")} required className="[&_input]:font-mono" {...AMOUNT_PROPS} onChange={(e) => setAmount(e.target.value)} />
      {method === "CRYPTO_ADDRESS" ? (
        <>
          <input type="hidden" name="network" value="USDT_BEP20" />
          <p className="text-xs text-muted">{t("withdraw.network")}: <span className="font-semibold text-warning">{t("withdraw.networks.USDT_BEP20")}</span></p>
          <TextField key="address" name="address" label={t("withdraw.address")} required autoComplete="off" spellCheck={false} maxLength={42} pattern="^\s*0[xX][0-9a-fA-F]{40}\s*$" className="[&_input]:font-mono" dir="ltr" hint={t("withdraw.addressHint")} />
        </>
      ) : (
        <>
          <TextField key="rip" name="address" label={t("withdraw.rip")} required autoComplete="off" inputMode="numeric" spellCheck={false} maxLength={26} pattern="^[\d\s-]{20,26}$" className="[&_input]:font-mono" dir="ltr" hint={t("withdraw.ripHint")} />
          <TextField name="name" label={t("withdraw.holderName")} required autoComplete="name" maxLength={80} />
          <p className="rounded-lg bg-surface-2 p-3 text-sm text-fg" data-testid="withdraw-dzd">
            {t("withdraw.rate", { rate: formatNumber(rate, locale, { min: 0, max: 2 }) })}
            {dzd && <> — {t("withdraw.youReceive")}: <span className="num font-semibold" dir="ltr">{dzd} DZD</span></>}
          </p>
        </>
      )}
      <p className="flex gap-2 rounded-lg bg-surface-2 p-3 text-xs text-muted"><ShieldAlert className="size-4 shrink-0" aria-hidden />{t(method === "BARIDIMOB" ? "withdraw.noticeBaridimob" : "withdraw.notice")}</p>
      <SubmitButton size="lg" data-testid="withdraw-submit"><ArrowUpFromLine />{t("withdraw.submit")}</SubmitButton>
    </ActionForm>
  );
}
