import type { Metadata } from "next";
import Link from "next/link";
import { Users, ArrowDownToLine, ArrowUpFromLine, Coins, Cpu, Wallet, LifeBuoy, Activity, ShieldCheck, ShieldAlert } from "lucide-react";
import { PageHeader, StatCard, StatusBadge, Usdt } from "@/components/dashboard/ui";
import { Alert } from "@/components/ui/alert";
import { AdminCharts } from "@/components/admin/admin-charts";
import { getI18n } from "@/i18n/server";
import { formatDateTime, formatNumber } from "@/i18n/format";
import { db } from "@/lib/db";
import { requirePermission } from "@/server/auth/current";
import { getAdminStats } from "@/server/services/stats";
import { verifyLedgerConsistency } from "@/server/services/ledger";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("admin.title") };
}

export default async function AdminOverviewPage() {
  await requirePermission("admin:access");
  const { t, locale } = await getI18n();
  const [s, issues] = await Promise.all([getAdminStats(db), verifyLedgerConsistency(db)]);
  const n = (v: string | number, dp = 0) => formatNumber(v, locale, { min: dp, max: dp });
  const amount = (v: string) => <Usdt value={n(v, 2)} />;
  const lastRun = s.simulation.lastRun;
  return (
    <>
      <PageHeader title={t("admin.title")} subtitle={t("demo.statsNotice")} />
      {s.simulation.paused && <Alert tone="warning" className="mb-4">{t("admin.simulation.pausedInfo")}</Alert>}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t("admin.overview.totalUsers")} icon={<Users />} value={<span className="num">{n(s.users.total)}</span>}
          sub={`${t("admin.overview.activeUsers")}: ${n(s.users.active30d)} · ${t("admin.overview.verified")}: ${n(s.users.verified)} · ${t("admin.overview.suspended")}: ${n(s.users.suspended)}`} />
        <StatCard label={t("admin.overview.deposits")} icon={<ArrowDownToLine />} value={amount(s.deposits.confirmedSum)}
          sub={<Link href="/admin/deposits?status=PENDING" className="hover:text-fg">{t("admin.overview.pendingDeposits", { count: s.deposits.pending })}</Link>} />
        <StatCard label={t("admin.overview.withdrawals")} icon={<ArrowUpFromLine />} value={amount(s.withdrawals.completedSum)}
          sub={<Link href="/admin/withdrawals" className="hover:text-fg">{t("admin.overview.pendingWithdrawals", { count: s.withdrawals.pending })}</Link>} />
        <StatCard label={t("admin.overview.rewards")} icon={<Coins />} value={amount(s.rewards.sum)} sub={`${n(s.rewards.count)} · ${t("dash.nav.rewards")}`} />
        <StatCard label={t("admin.overview.contracts")} icon={<Cpu />} value={<span className="num">{n(s.contracts.active)}</span>}
          sub={<span>{t("admin.overview.hashrate")}: <span className="num">{n(s.contracts.hashrateTh, 2)} TH/s</span></span>} />
        <StatCard label={t("admin.overview.wallets")} icon={<Wallet />} value={amount(s.wallets.available)}
          sub={<span>{t("dash.lockedBalance")}: <span className="num">{n(s.wallets.locked, 2)}</span></span>} />
        <StatCard label={t("admin.overview.openTickets")} icon={<LifeBuoy />} value={<span className="num">{n(s.support.open)}</span>} />
        <StatCard label={t("admin.overview.lastRun")} icon={<Activity />}
          value={lastRun ? <StatusBadge status={lastRun.status} t={t} /> : <span className="text-base text-muted">{t("admin.overview.never")}</span>}
          sub={lastRun ? formatDateTime(lastRun.startedAt, locale) : undefined} />
      </div>
      <div className="mb-6">
        {issues.length === 0 ? (
          <Alert tone="success" title={t("admin.overview.ledgerCheck")}><span className="inline-flex items-center gap-1"><ShieldCheck className="size-4" aria-hidden />{t("admin.overview.ledgerOk")}</span></Alert>
        ) : (
          <Alert tone="danger" title={t("admin.overview.ledgerCheck")}>
            <span className="inline-flex items-center gap-1"><ShieldAlert className="size-4" aria-hidden />{t("admin.overview.ledgerIssues", { count: issues.length })}</span>
            <ul className="mt-2 list-disc ps-5 text-xs">{issues.slice(0, 10).map((i, k) => <li key={k}><span className="num">{i.userId}</span>: {i.problem}</li>)}</ul>
          </Alert>
        )}
      </div>
      <AdminCharts series={s.series} />
    </>
  );
}
