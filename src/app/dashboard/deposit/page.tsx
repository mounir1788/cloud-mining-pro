import type { Metadata } from "next";
import QRCode from "qrcode";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { PageHeader, StatusBadge, TxId, EmptyState } from "@/components/dashboard/ui";
import { DepositForm, GatewayDepositForm } from "@/components/dashboard/wallet-forms";
import { Alert } from "@/components/ui/alert";
import { binanceConfigured, bscDirectConfigured, env, gatewayConfigured } from "@/lib/env";
import { listOpenDirectDeposits } from "@/server/services/direct-deposits";
import { DirectDepositCard, DirectDepositForm, type DirectDepositView } from "@/components/dashboard/direct-deposit";
import { getI18n } from "@/i18n/server";
import { formatDateTime, formatNumber, formatReceived, formatUsdt } from "@/i18n/format";
import { db } from "@/lib/db";
import { requireUser } from "@/server/auth/current";
import { DEMO_PAYMENT_METHODS, listUserDeposits } from "@/server/services/deposits";
import { getSettings } from "@/server/services/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("deposit.title") };
}

export default async function DepositPage({ searchParams }: { searchParams: Promise<{ paid?: string }> }) {
  const { user } = await requireUser();
  const { t, locale, live } = await getI18n();
  const { paid } = await searchParams;
  const gateway = live && gatewayConfigured();
  const direct = live && bscDirectConfigured();
  const acceptsRef = direct && binanceConfigured();
  const [settings, deposits] = await Promise.all([getSettings(db), listUserDeposits(db, user.id)]);
  // Open direct transfers: the address shown is the operator's configured BSC address (never generated).
  let openDirect: DirectDepositView[] = [];
  if (direct) {
    const address = env().BSC_DEPOSIT_ADDRESS!;
    const qr = await QRCode.toDataURL(address, { margin: 1, width: 272 });
    openDirect = (await listOpenDirectDeposits(db, user.id)).map((d) => ({
      id: d.id, txId: d.txId, address, qr, expiresAt: d.expiresAt!.toISOString(),
      claim: d.txHash ?? d.providerPaymentId, claimIsHash: Boolean(d.txHash),
      status: d.providerStatus ?? "awaiting_transfer", received: d.actuallyPaid, acceptsRef,
    }));
  }
  const usdt = (v: { toString(): string } | string) => formatUsdt(v.toString(), locale);
  return (
    <>
      <PageHeader title={t("deposit.title")} subtitle={t("deposit.subtitle")} />
      <div className={live ? "grid gap-6 2xl:grid-cols-[1fr_1fr]" : "grid gap-6 lg:grid-cols-[1fr_1.2fr]"}>
        <Card>
          <CardHeader>
            <CardTitle>{t("deposit.title")}</CardTitle>
            {!live && <p className="text-xs text-muted">{t("deposit.limits", { min: settings["deposits.minAmount"], max: settings["deposits.maxAmount"], daily: settings["deposits.dailyLimit"] })}</p>}
            {!live && <p className="text-xs text-subtle">{settings["deposits.autoConfirm"] ? t("deposit.autoConfirm") : t("deposit.manualReview")}</p>}
          </CardHeader>
          <CardContent>
            {live && paid && <Alert tone="info" className="mb-4">{t("deposit.returned", { txId: paid.slice(0, 40) })}</Alert>}
            {live ? (
              <div className="grid gap-6">
                {openDirect.map((d) => <DirectDepositCard key={d.id} d={d} />)}
                {(gateway || !direct) && <section className="grid gap-3" data-testid="deposit-gateway">
                  <div><h3 className="font-semibold text-fg">{t("deposit.gatewayTitle")}</h3><p className="text-xs text-muted">{t("deposit.gatewayHint")}</p><p className="text-xs text-subtle">{t("deposit.limits", { min: settings["deposits.minAmount"], max: settings["deposits.maxAmount"], daily: settings["deposits.dailyLimit"] })}</p></div>
                  {!gateway && <Alert tone="warning" data-testid="gateway-missing">{t("deposit.gatewayMissing")}</Alert>}
                  <GatewayDepositForm enabled={gateway} />
                </section>}
                <section className={gateway || !direct ? "grid gap-3 border-t border-border pt-6" : "grid gap-3"} data-testid="deposit-direct">
                  <div><h3 className="font-semibold text-fg">{t("deposit.directTitle")}</h3><p className="text-xs text-muted">{t("deposit.directHint")}</p></div>
                  {!direct && <Alert tone="warning" data-testid="direct-missing">{t("deposit.directMissing")}</Alert>}
                  {openDirect.every((d) => d.claim) && <DirectDepositForm enabled={direct} />}
                </section>
              </div>
            ) : <DepositForm methods={DEMO_PAYMENT_METHODS} />}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("deposit.history")}</CardTitle></CardHeader>
          <CardContent>
            {deposits.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
              <Table data-testid="deposit-history">
                <THead><TR><TH>{t("common.date")}</TH><TH>{t("common.reference")}</TH><TH>{t("common.method")}</TH><TH className="text-end">{t("common.amount")}</TH><TH>{t("common.status")}</TH></TR></THead>
                <TBody>
                  {deposits.map((d) => (
                    <TR key={d.id}>
                      <TD className="whitespace-nowrap text-xs text-muted">{formatDateTime(d.createdAt, locale)}</TD>
                      <TD><TxId id={d.txId} /></TD>
                      <TD className="text-xs">{t(`deposit.${d.method}`)}{d.txHash && <a href={`https://bscscan.com/tx/${d.txHash}`} target="_blank" rel="noopener noreferrer" className="num block truncate text-[11px] text-accent-strong hover:underline" dir="ltr">{d.txHash.slice(0, 10)}…{d.txHash.slice(-6)}</a>}{d.fiatAmount && <span className="num block text-[11px] text-subtle" dir="ltr">{formatNumber(d.fiatAmount.toString(), locale)} {d.fiatCurrency}</span>}{d.status === "PENDING" && d.paymentUrl && <a href={d.paymentUrl} rel="noopener noreferrer" className="block font-semibold text-accent-strong hover:underline">{t("deposit.openPayment")}</a>}</TD>
                      <TD className="num text-end font-semibold">{d.method === "CRYPTO_DIRECT" ? formatReceived(d.amount.toString(), locale) : usdt(d.amount)}</TD>
                      <TD><StatusBadge status={d.status} t={t} /></TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
