import type { Metadata } from "next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { PageHeader, StatusBadge, EmptyState } from "@/components/dashboard/ui";
import { PlanCard } from "@/components/marketing/plan-card";
import { ActivatePlanButton } from "@/components/dashboard/wallet-forms";
import { getI18n } from "@/i18n/server";
import { formatDate, formatNumber, formatUsdt } from "@/i18n/format";
import { db } from "@/lib/db";
import { requireUser } from "@/server/auth/current";
import { listUserContracts } from "@/server/services/plans";
import { getWallet } from "@/server/services/ledger";
import { getPlanViews } from "@/server/views/plans";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("plans.title") };
}

export default async function DashboardPlansPage() {
  const { user } = await requireUser();
  const { t, locale } = await getI18n();
  const [{ plans, multiplier }, contracts, wallet] = await Promise.all([getPlanViews(locale), listUserContracts(db, user.id), getWallet(db, user.id)]);
  const usdt = (v: { toString(): string } | string, dp = 2) => formatUsdt(v.toString(), locale, dp);
  return (
    <>
      <PageHeader title={t("plans.title")} subtitle={t("plans.subtitle")}
        actions={<p className="rounded-xl border border-border bg-surface px-4 py-2 text-sm text-muted">{t("dash.availableBalance")}: <span className="num font-semibold text-fg">{usdt(wallet.availableBalance)}</span></p>} />
      {plans.length === 0 ? <EmptyState>{t("plans.unavailable")}</EmptyState> : (
        <div className="flex flex-wrap justify-center gap-5 *:w-full md:*:w-[calc((100%-1.25rem)/2)] xl:*:w-[calc((100%-2.5rem)/3)]">
          {plans.map((p) => (
            <PlanCard key={p.id} plan={p} t={t} locale={locale} action={<ActivatePlanButton planId={p.id} planName={p.name} price={p.priceUsdt} featured={p.isFeatured} />} />
          ))}
        </div>
      )}
      <p className="mt-4 text-xs text-subtle">{t("plans.estimateNote", { multiplier })}</p>

      <Card className="mt-8">
        <CardHeader><CardTitle>{t("dash.contracts")}</CardTitle></CardHeader>
        <CardContent>
          {contracts.length === 0 ? <EmptyState>{t("dash.noActivePlan")}</EmptyState> : (
            <Table data-testid="contracts-table">
              <THead>
                <TR>
                  <TH>{t("rewards.contract")}</TH><TH>{t("rewards.hashrate")}</TH><TH>{t("dash.started")}</TH>
                  <TH>{t("plans.duration")}</TH><TH>{t("dash.nextReward")}</TH><TH className="text-end">{t("dash.earned")}</TH><TH>{t("common.status")}</TH>
                </TR>
              </THead>
              <TBody>
                {contracts.map((c) => (
                  <TR key={c.id}>
                    <TD className="font-semibold">{c.planName}<p className="num text-xs font-normal text-subtle">{usdt(c.priceUsdt)}</p></TD>
                    <TD className="num">{formatNumber(c.hashrateTh.toString(), locale, { min: 0, max: 2 })} TH/s</TD>
                    <TD className="whitespace-nowrap text-xs">{formatDate(c.activatedAt, locale)}</TD>
                    <TD className="whitespace-nowrap text-xs">{t("dash.progress", { done: c.daysCredited, total: c.durationDays })}</TD>
                    <TD className="whitespace-nowrap text-xs">{c.status === "ACTIVE" || c.status === "PAUSED" ? formatDate(c.nextRewardDate, locale) : "—"}</TD>
                    <TD className="num text-end">{usdt(c.totalRewarded, 4)}</TD>
                    <TD><StatusBadge status={c.status} t={t} /></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
