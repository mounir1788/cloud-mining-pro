import type { Metadata } from "next";
import { Card, CardContent } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { PageHeader, Pagination, EmptyState, StatCard } from "@/components/dashboard/ui";
import { getI18n } from "@/i18n/server";
import { formatDate, formatNumber, formatUsdt } from "@/i18n/format";
import { db } from "@/lib/db";
import { requireUser } from "@/server/auth/current";
import { Coins, Hash } from "lucide-react";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("rewards.title") };
}

const PAGE_SIZE = 25;

export default async function RewardsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { user } = await requireUser();
  const { t, locale } = await getI18n();
  const page = Math.max(1, Number.parseInt((await searchParams).page ?? "1", 10) || 1);
  const [items, agg] = await Promise.all([
    db.simulatedReward.findMany({
      where: { userId: user.id },
      orderBy: [{ rewardDate: "desc" }, { createdAt: "desc" }],
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      include: { contract: { select: { planName: true } } },
    }),
    db.simulatedReward.aggregate({ where: { userId: user.id }, _sum: { amount: true }, _count: true }),
  ]);
  const pages = Math.max(1, Math.ceil(agg._count / PAGE_SIZE));
  return (
    <>
      <PageHeader title={t("rewards.title")} subtitle={t("rewards.subtitle")} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2">
        <StatCard tone="accent" label={t("rewards.total")} icon={<Coins />} value={<span className="num">{formatUsdt((agg._sum.amount ?? 0).toString(), locale, 8)}</span>} sub={t("demo.figuresNotice")} />
        <StatCard label={t("dash.nav.rewards")} icon={<Hash />} value={<span className="num">{agg._count}</span>} sub={t("common.utcNote")} />
      </div>
      <Card>
        <CardContent className="pt-5">
          {items.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
            <Table data-testid="rewards-table">
              <THead>
                <TR><TH>{t("rewards.rewardDay")}</TH><TH>{t("rewards.contract")}</TH><TH>{t("rewards.hashrate")}</TH><TH>{t("rewards.rate")}</TH><TH>{t("rewards.multiplier")}</TH><TH className="text-end">{t("common.amount")}</TH></TR>
              </THead>
              <TBody>
                {items.map((r) => (
                  <TR key={r.id}>
                    <TD className="whitespace-nowrap">{formatDate(r.rewardDate, locale)}</TD>
                    <TD>{r.contract.planName}</TD>
                    <TD className="num">{formatNumber(r.hashrateTh.toString(), locale, { min: 0, max: 2 })} TH/s</TD>
                    <TD className="num">{formatNumber(r.ratePerTh.toString(), locale, { min: 3, max: 8 })}</TD>
                    <TD className="num">×{formatNumber(r.multiplier.toString(), locale, { min: 2, max: 4 })}</TD>
                    <TD className="num text-end font-semibold text-accent-strong">+{formatUsdt(r.amount.toString(), locale, 8)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
          <Pagination page={page} pages={pages} href={(p) => `/dashboard/rewards?page=${p}`} t={t} />
        </CardContent>
      </Card>
    </>
  );
}
