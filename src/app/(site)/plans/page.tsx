import type { Metadata } from "next";
import Link from "next/link";
import { PageHero, Section } from "@/components/marketing/sections";
import { PlanCard } from "@/components/marketing/plan-card";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { getI18n } from "@/i18n/server";
import { formatNumber, formatUsdt } from "@/i18n/format";
import { getPlanViews } from "@/server/views/plans";
import { getCurrentUser } from "@/server/auth/current";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("plans.title") };
}

export default async function PlansPage() {
  const { t, locale } = await getI18n();
  const [{ plans, multiplier }, user] = await Promise.all([getPlanViews(locale), getCurrentUser()]);
  const href = user ? "/dashboard/plans" : "/register";
  return (
    <>
      <PageHero title={t("plans.title")} subtitle={t("plans.subtitle")} />
      <Section>
        {plans.length === 0 ? (
          <p className="text-center text-muted">{t("plans.unavailable")}</p>
        ) : (
          <>
            <div className="flex flex-wrap justify-center gap-6 *:w-full md:*:w-[calc((100%-1.5rem)/2)] lg:*:w-[calc((100%-3rem)/3)]">
              {plans.map((p) => (
                <PlanCard key={p.id} plan={p} t={t} locale={locale}
                  action={<Button asChild className="w-full" variant={p.isFeatured ? "default" : "secondary"}><Link href={href}>{t("plans.activate")}</Link></Button>} />
              ))}
            </div>
            <p className="mt-6 text-center text-xs text-subtle">{t("plans.estimateNote", { multiplier })}</p>

            <h2 className="mb-4 mt-16 text-xl font-semibold text-fg">{t("plans.compareTitle")}</h2>
            <Table>
              <THead>
                <TR>
                  <TH>{t("admin.plans.name")}</TH>
                  <TH>{t("plans.hashrate")}</TH>
                  <TH>{t("plans.duration")}</TH>
                  <TH>{t("plans.price")}</TH>
                  <TH>{t("plans.rate")}</TH>
                  <TH>{t("plans.estDaily")}</TH>
                  <TH>{t("plans.estTotal")}</TH>
                </TR>
              </THead>
              <TBody>
                {plans.map((p) => (
                  <TR key={p.id}>
                    <TD className="font-semibold text-fg">{p.name}</TD>
                    <TD className="num">{formatNumber(p.hashrateTh, locale, { min: 0, max: 2 })} TH/s</TD>
                    <TD>{p.durationDays} {t("common.days")}</TD>
                    <TD className="num">{formatUsdt(p.priceUsdt, locale)}</TD>
                    <TD className="num">{formatNumber(p.dailyRewardPerTh, locale, { min: 3, max: 6 })}</TD>
                    <TD className="num">{formatUsdt(p.estDaily, locale, 4)}</TD>
                    <TD className="num">{formatUsdt(p.estTotal, locale)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <p className="mt-4 text-xs font-semibold text-demo">{t("demo.planNotice")}</p>
          </>
        )}
      </Section>
    </>
  );
}
