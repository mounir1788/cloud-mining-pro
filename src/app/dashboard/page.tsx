import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowDownToLine, ArrowUpFromLine, Coins, Cpu, History, Wallet, Lock, Gauge, CalendarClock, Megaphone, PauseCircle, Activity,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader, StatCard, StatusBadge, Usdt } from "@/components/dashboard/ui";
import { LedgerTable } from "@/components/dashboard/ledger-table";
import { AccruingTicker } from "@/components/dashboard/accruing-ticker";
import { UserCharts } from "@/components/dashboard/user-charts";
import { VerifyEmailBanner } from "@/components/dashboard/verify-banner";
import { getI18n } from "@/i18n/server";
import { formatDate, formatNumber, formatUsdt } from "@/i18n/format";
import { db } from "@/lib/db";
import { dec } from "@/lib/money";
import { smtpConfigured } from "@/lib/env";
import { requireUser } from "@/server/auth/current";
import { getWallet, listLedger } from "@/server/services/ledger";
import { getMiningOverview } from "@/server/services/simulation";
import { getUserCharts } from "@/server/services/stats";
import { listActiveAnnouncements } from "@/server/services/cms";
import { getSetting } from "@/server/services/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("dash.nav.overview") };
}

const ANN_TONE = { INFO: "info", SUCCESS: "success", WARNING: "warning" } as const;

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const { user } = await requireUser();
  const { t, locale, live } = await getI18n();
  const [wallet, overview, charts, recent, announcements, requireVerify] = await Promise.all([
    getWallet(db, user.id),
    getMiningOverview(db, user.id),
    getUserCharts(db, user.id, 30),
    listLedger(db, user.id, { pageSize: 8 }),
    listActiveAnnouncements(db, locale),
    getSetting(db, "auth.requireEmailVerification"),
  ]);
  const { welcome } = await searchParams;
  const usdt = (v: { toString(): string } | string, dp = 2) => formatUsdt(v.toString(), locale, dp);
  const amount = (v: { toString(): string } | string, dp = 2) => <Usdt value={formatNumber(v.toString(), locale, { min: dp, max: dp })} />;
  const total = dec(wallet.availableBalance).add(dec(wallet.lockedBalance));
  const name = user.profile?.fullName ?? user.email;

  return (
    <>
      <PageHeader title={t("dash.greeting", { name })} subtitle={t("dash.subtitle")} />

      {welcome === "1" && <Alert tone="success" className="mb-4">{t("auth.registered")}</Alert>}
      {!user.emailVerifiedAt && requireVerify && <VerifyEmailBanner smtp={smtpConfigured()} />}
      {overview.globalPaused && <Alert tone="warning" className="mb-4">{t("dash.globalPaused")}</Alert>}

      {announcements.length > 0 && (
        <div className="mb-6 grid gap-2" aria-label={t("dash.announcements")}>
          {announcements.map((a) => (
            <Alert key={a.id} tone={ANN_TONE[a.level as keyof typeof ANN_TONE] ?? "info"} title={<span className="inline-flex items-center gap-1.5"><Megaphone className="size-3.5" aria-hidden />{a.title}</span>}>
              <span className="whitespace-pre-line">{a.body}</span>
            </Alert>
          ))}
        </div>
      )}

      {/* Balances */}
      <section aria-labelledby="balances-h" className="mb-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="balances-h" className="text-sm font-semibold uppercase tracking-wide text-muted">{t("dash.balances")}</h2>
          <span className={live ? "text-xs text-subtle" : "text-xs text-demo"}>{t("demo.figuresNotice")}</span>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-5">
          <StatCard testId="balance-total" tone="accent" className="col-span-2 lg:col-span-1" label={t("dash.totalBalance")} icon={<Wallet />} value={amount(total.toFixed(8))}
            sub={<span className="flex items-center gap-1"><Lock className="size-3" aria-hidden />{t("dash.lockedBalance")}: <span className="num">{usdt(wallet.lockedBalance)}</span></span>} />
          <StatCard testId="balance-available" label={t("dash.availableBalance")} icon={<Wallet />} value={amount(wallet.availableBalance)} />
          <StatCard testId="balance-rewards" label={t("dash.totalRewards")} icon={<Coins />} value={amount(wallet.totalRewards, 4)} />
          <StatCard testId="balance-deposits" label={t("dash.totalDeposits")} icon={<ArrowDownToLine />} value={amount(wallet.totalDeposited)} />
          <StatCard testId="balance-withdrawals" label={t("dash.totalWithdrawals")} icon={<ArrowUpFromLine />} value={amount(wallet.totalWithdrawn)} />
        </div>
      </section>

      {/* Mining + quick actions */}
      <div className="mb-6 grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2"><Activity className="size-4 text-accent" aria-hidden />{t("dash.mining")}</CardTitle>
            <span className="flex items-center gap-2 text-sm" data-testid="sim-status">
              {overview.status === "RUNNING" ? <span className="size-2 animate-pulse-dot rounded-full bg-accent" aria-hidden /> : <PauseCircle className="size-4 text-warning" aria-hidden />}
              <span className={overview.status === "RUNNING" ? "font-semibold text-accent-strong" : "font-semibold text-warning"}>{t(`dash.status${overview.status}`)}</span>
            </span>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <div className="rounded-xl bg-surface-2 p-4">
                <dt className="flex items-center gap-1.5 text-xs text-muted"><Gauge className="size-3.5" aria-hidden />{t("dash.hashrate")}</dt>
                <dd className="mt-1 text-lg font-bold" data-testid="hashrate"><span className="num">{formatNumber(overview.hashrateTh, locale, { min: 0, max: 2 })}</span> <span className="text-sm text-accent-strong">TH/s</span></dd>
              </div>
              <div className="rounded-xl bg-surface-2 p-4">
                <dt className="flex items-center gap-1.5 text-xs text-muted"><Cpu className="size-3.5" aria-hidden />{t("dash.activePlan")}</dt>
                <dd className="mt-1 truncate text-lg font-bold text-fg">
                  {overview.activeContracts.length === 0 ? <span className="text-muted">{t("dash.noActivePlan")}</span>
                    : overview.activeContracts.length === 1 ? overview.activeContracts[0].planName
                    : t("dash.activePlans", { count: overview.activeContracts.length })}
                </dd>
              </div>
              <div className="rounded-xl bg-surface-2 p-4">
                <dt className="text-xs text-muted">{t("dash.dailyReward")}</dt>
                <dd className="mt-1 text-lg font-bold text-fg">{overview.estimateAvailable ? amount(overview.dailyReward, 4) : <span className="text-sm font-normal text-subtle">{t("plans.noHistory")}</span>}</dd>
              </div>
              <div className="rounded-xl bg-surface-2 p-4">
                <dt className="text-xs text-muted">{t("dash.accumulated")}</dt>
                <dd className="mt-1 text-lg font-bold text-fg">{amount(overview.accumulated, 4)}</dd>
              </div>
              {live ? (
                <div className="col-span-2 rounded-xl border border-border bg-surface-2 p-4 md:col-span-1" data-testid="payout-schedule">
                  <dt className="text-xs text-muted">{t("dash.accruing")}</dt>
                  <dd className="mt-1 text-sm text-fg">{t("dash.accruingHint")}</dd>
                </div>
              ) : (
                <div className="col-span-2 rounded-xl border border-accent/25 bg-accent-soft p-4">
                  <dt className="text-xs text-muted">{t("dash.accruing")}</dt>
                  <dd className="mt-1 text-lg font-bold text-accent-strong">
                    <AccruingTicker dailyReward={overview.dailyReward} running={overview.status === "RUNNING"} serverTime={overview.serverTime} /> <span className="text-sm text-muted">USDT</span>
                  </dd>
                  <p className="mt-1 text-[11px] text-subtle">{t("dash.accruingHint")}</p>
                </div>
              )}
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("dash.quickActions")}</CardTitle></CardHeader>
          <CardContent className="grid gap-2">
            <Button asChild className="justify-start"><Link href="/dashboard/deposit"><ArrowDownToLine />{t("dash.qaDeposit")}</Link></Button>
            <Button asChild variant="secondary" className="justify-start"><Link href="/dashboard/plans"><Cpu />{t("dash.qaActivate")}</Link></Button>
            <Button asChild variant="secondary" className="justify-start"><Link href="/dashboard/rewards"><Coins />{t("dash.qaRewards")}</Link></Button>
            <Button asChild variant="secondary" className="justify-start"><Link href="/dashboard/withdraw"><ArrowUpFromLine />{t("dash.qaWithdraw")}</Link></Button>
            <Button asChild variant="secondary" className="justify-start"><Link href="/dashboard/transactions"><History />{t("dash.qaHistory")}</Link></Button>
          </CardContent>
        </Card>
      </div>

      {/* Contracts */}
      {overview.activeContracts.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">{t("dash.contracts")}</h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {overview.activeContracts.map((c) => {
              const pct = Math.min(100, Math.round((c.daysCredited / c.durationDays) * 100));
              return (
                <div key={c.id} className="rounded-2xl border border-border bg-surface p-4" data-testid="contract-card">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-fg">{c.planName}</p>
                    <StatusBadge status={c.status} t={t} />
                  </div>
                  <p className="mt-1 text-xs text-muted"><span className="num">{formatNumber(c.hashrateTh, locale, { min: 0, max: 2 })} TH/s</span> · <span className="num">{usdt(c.dailyReward, 4)}</span> {t("common.perDay")}</p>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("dash.progress", { done: c.daysCredited, total: c.durationDays })}>
                    <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-2 flex justify-between text-xs text-subtle">
                    <span>{t("dash.progress", { done: c.daysCredited, total: c.durationDays })}</span>
                    <span className="flex items-center gap-1"><CalendarClock className="size-3" aria-hidden />{formatDate(c.nextRewardDate, locale)}</span>
                  </div>
                  <p className="mt-2 text-xs text-muted">{t("dash.earned")}: <span className="num text-fg">{usdt(c.totalRewarded, 4)}</span></p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Charts */}
      <section className="mb-6" aria-label="Charts">
        <UserCharts data={charts} />
      </section>

      {/* Recent ledger */}
      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>{t("dash.recent")}</CardTitle>
          <div className="flex items-center gap-2">
            {!live && <Badge tone="demo">{t("demo.simulated")}</Badge>}
            <Link href="/dashboard/transactions" className="text-sm font-semibold text-accent-strong hover:underline">{t("common.viewAll")}</Link>
          </div>
        </CardHeader>
        <CardContent><LedgerTable entries={recent.items} t={t} locale={locale} /></CardContent>
      </Card>
    </>
  );
}
