import type { Metadata } from "next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { PageHeader, StatusBadge, TxId, EmptyState } from "@/components/dashboard/ui";
import { LiveWithdrawForm, WithdrawForm } from "@/components/dashboard/wallet-forms";
import { getI18n } from "@/i18n/server";
import { formatDateTime, formatNumber, formatUsdt } from "@/i18n/format";
import { db } from "@/lib/db";
import { requireUser } from "@/server/auth/current";
import { getWallet } from "@/server/services/ledger";
import { DEMO_WITHDRAWAL_METHODS, listUserWithdrawals } from "@/server/services/withdrawals";
import { getSettings } from "@/server/services/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("withdraw.title") };
}

export default async function WithdrawPage() {
  const { user } = await requireUser();
  const { t, locale, live } = await getI18n();
  const [settings, wallet, withdrawals] = await Promise.all([getSettings(db), getWallet(db, user.id), listUserWithdrawals(db, user.id)]);
  const usdt = (v: { toString(): string } | string) => formatUsdt(v.toString(), locale);
  return (
    <>
      <PageHeader title={t("withdraw.title")} subtitle={t("withdraw.subtitle")} />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <Card>
          <CardHeader>
            <CardTitle>{t("withdraw.title")}</CardTitle>
            <p className="text-xs text-muted">{t("withdraw.limits", { min: settings["withdrawals.minAmount"], max: settings["withdrawals.maxAmount"], available: usdt(wallet.availableBalance) })}</p>
          </CardHeader>
          <CardContent>{live ? <LiveWithdrawForm baridimob={settings["baridimob.withdrawalsEnabled"]} rate={settings["baridimob.dzdPerUsd"]} /> : <WithdrawForm methods={DEMO_WITHDRAWAL_METHODS} />}</CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("withdraw.history")}</CardTitle></CardHeader>
          <CardContent>
            {withdrawals.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
              <Table data-testid="withdraw-history">
                <THead><TR><TH>{t("common.date")}</TH><TH>{t("common.reference")}</TH><TH>{t("common.method")}</TH><TH className="text-end">{t("common.amount")}</TH><TH>{t("common.status")}</TH></TR></THead>
                <TBody>
                  {withdrawals.map((w) => (
                    <TR key={w.id}>
                      <TD className="whitespace-nowrap text-xs text-muted">{formatDateTime(w.createdAt, locale)}</TD>
                      <TD><TxId id={w.txId} />{w.destinationLabel && <p className="text-xs text-subtle">{w.destinationLabel}</p>}</TD>
                      <TD className="text-xs">
                        {w.method === "BARIDIMOB" ? t("withdraw.BARIDIMOB") : w.payoutNetwork ? t(`withdraw.networks.${w.payoutNetwork}`) : t(`withdraw.${w.method}`)}
                        {w.payoutAddress && <p className="num max-w-48 text-[11px] text-subtle wrap-anywhere" dir="ltr">{w.payoutAddress}</p>}
                        {w.payoutName && <p className="max-w-48 text-[11px] text-subtle">{w.payoutName}</p>}
                        {w.fiatAmount && <p className="num text-[11px] font-semibold text-fg" dir="ltr">{formatNumber(w.fiatAmount.toString(), locale)} {w.fiatCurrency}</p>}
                        {w.payoutReference && <p className="num max-w-48 text-[11px] text-accent-strong wrap-anywhere" data-testid="payout-reference">{t("withdraw.reference")}: {w.payoutReference}</p>}
                      </TD>
                      <TD className="num text-end font-semibold">{usdt(w.amount)}</TD>
                      <TD><StatusBadge status={w.status} t={t} />{w.reviewNote && <p className="mt-1 max-w-48 text-xs text-subtle">{w.reviewNote}</p>}</TD>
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
