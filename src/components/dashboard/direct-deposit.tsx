"use client";

import { useState } from "react";
import { ArrowDownToLine, Check, Copy, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { TextField } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import { directDepositAction, directRecheckAction, directTxHashAction } from "@/server/actions/wallet";

export function CopyButton({ text, testId }: { text: string; testId?: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      data-testid={testId}
      onClick={() => navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => undefined)}
    >
      {copied ? <Check /> : <Copy />}{copied ? t("common.copied") : t("common.copy")}
    </Button>
  );
}

/** Live mode: opens a deposit of any amount — the page then shows the operator's BEP20 address. */
export function DirectDepositForm({ enabled }: { enabled: boolean }) {
  const { t } = useI18n();
  return (
    <ActionForm action={directDepositAction} className="grid gap-4">
      <SubmitButton size="lg" variant="secondary" disabled={!enabled} data-testid="direct-submit"><ArrowDownToLine />{t("deposit.directSubmit")}</SubmitButton>
    </ActionForm>
  );
}

export type DirectDepositView = {
  id: string;
  txId: string;
  address: string;
  qr: string;
  expiresAt: string;
  /** The TxID the customer entered (blockchain hash or exchange reference). */
  claim: string | null;
  /** Whether the claim is a blockchain hash (links to BscScan). */
  claimIsHash: boolean;
  status: string;
  received: string | null;
  /** Binance verification: exchange references are accepted too. */
  acceptsRef: boolean;
};

const RECHECKABLE = ["submitted", "not_found", "confirming", "rpc_error", "exchange_error"];
const CAN_ENTER = ["awaiting_transfer", "tx_failed", "no_transfer", "too_old", "tx_used", "not_found"];

/** The operator's address for one open deposit, and the TxID form. */
export function DirectDepositCard({ d }: { d: DirectDepositView }) {
  const { t, dateTime } = useI18n();
  const canRecheck = Boolean(d.claim) && RECHECKABLE.includes(d.status);
  return (
    <div className="grid gap-4 rounded-2xl border border-accent/40 bg-surface-2 p-5" data-testid="direct-instructions">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-fg">{t("deposit.direct.title", { txId: d.txId })}</p>
        <span className="rounded-full bg-surface px-2.5 py-1 text-xs text-muted" data-testid="direct-status">{t(`deposit.direct.status.${d.status}`)}</span>
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <dl className="grid gap-3 text-sm">
          <div>
            <dt className="text-xs text-muted">{t("deposit.direct.toAddress")}</dt>
            <dd className="flex flex-wrap items-center gap-2"><code className="num break-all rounded bg-surface px-2 py-1 text-xs text-fg" dir="ltr" data-testid="direct-address">{d.address}</code><CopyButton text={d.address} testId="copy-address" /></dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t("deposit.direct.network")}</dt>
            <dd className="font-semibold text-warning">{t("deposit.direct.networkValue")}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t("deposit.direct.amountLabel")}</dt>
            <dd className="text-fg">{t("deposit.direct.anyAmount")}</dd>
          </div>
        </dl>
        {/* QR of the operator's address only (generated server-side from configuration). */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={d.qr} alt={d.address} width={136} height={136} className="size-34 justify-self-center rounded-lg bg-white p-1.5" />
      </div>

      <p className="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs font-semibold text-warning"><ShieldAlert className="size-4 shrink-0" aria-hidden />{t("deposit.direct.warning")}</p>

      {d.claim && (
        <p className="text-xs text-muted">
          {t("deposit.direct.submittedHash")}:{" "}
          {d.claimIsHash
            ? <a className="num break-all text-accent-strong hover:underline" dir="ltr" href={`https://bscscan.com/tx/${d.claim}`} target="_blank" rel="noopener noreferrer">{d.claim}</a>
            : <span className="num break-all text-fg" dir="ltr">{d.claim}</span>}
          {d.received && <> · {t("deposit.direct.received")}: <span className="num" dir="ltr">{d.received} USDT</span></>}
        </p>
      )}

      {(!d.claim || CAN_ENTER.includes(d.status)) && (
        <ActionForm action={directTxHashAction} className="grid gap-3">
          <input type="hidden" name="depositId" value={d.id} />
          <TextField
            name="txHash"
            label={t(d.acceptsRef ? "deposit.direct.txIdLabel" : "deposit.direct.txHash")}
            hint={t(d.acceptsRef ? "deposit.direct.txIdHint" : "deposit.direct.txHashHint")}
            required autoComplete="off" spellCheck={false} maxLength={100}
            pattern={d.acceptsRef ? undefined : "^\\s*0[xX][0-9a-fA-F]{64}\\s*$"}
            className="[&_input]:font-mono" dir="ltr"
          />
          <SubmitButton data-testid="direct-hash-submit"><ShieldCheck />{t("deposit.direct.submitHash")}</SubmitButton>
        </ActionForm>
      )}
      {!d.claim && <p className="text-xs text-subtle">{t("deposit.direct.expires", { date: dateTime(d.expiresAt) })}</p>}
      {canRecheck && (
        <ActionForm action={directRecheckAction}>
          <input type="hidden" name="depositId" value={d.id} />
          <SubmitButton variant="secondary" size="sm" data-testid="direct-recheck"><RefreshCw />{t("deposit.direct.recheck")}</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
