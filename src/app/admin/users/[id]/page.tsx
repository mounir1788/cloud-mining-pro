import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Ban, CheckCircle2, MailCheck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { PageHeader, StatusBadge, StatCard, Usdt, TxId, EmptyState } from "@/components/dashboard/ui";
import { LedgerTable } from "@/components/dashboard/ledger-table";
import { ActionButton, AdminForm } from "@/components/admin/forms";
import { getI18n } from "@/i18n/server";
import { formatDate, formatDateTime, formatNumber, formatUsdt } from "@/i18n/format";
import { db } from "@/lib/db";
import { requirePermission } from "@/server/auth/current";
import { can } from "@/server/auth/rbac";
import { getUserDetail } from "@/server/services/admin-users";
import { adjustBalanceAction, markEmailVerifiedAction, setUserRoleAction, setUserStatusAction } from "@/server/actions/admin";

export default async function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { user: me } = await requirePermission("admin:users");
  const { t, locale } = await getI18n();
  const { id } = await params;
  const u = await getUserDetail(db, id);
  if (!u) notFound();
  const self = u.id === me.id;
  const usdt = (v: { toString(): string }) => formatUsdt(v.toString(), locale);
  return (
    <>
      <Link href="/admin/users" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft className="size-4 rtl:rotate-180" />{t("common.back")}</Link>
      <PageHeader title={u.profile?.fullName ?? u.email} subtitle={u.email} demo={false}
        actions={<><Badge tone="info">{u.role.name}</Badge><StatusBadge status={u.status} t={t} /></>} />

      {u.wallet && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label={t("dash.availableBalance")} value={<Usdt value={formatNumber(u.wallet.availableBalance.toString(), locale)} />} />
          <StatCard label={t("dash.lockedBalance")} value={<Usdt value={formatNumber(u.wallet.lockedBalance.toString(), locale)} />} />
          <StatCard label={t("dash.totalRewards")} value={<Usdt value={formatNumber(u.wallet.totalRewards.toString(), locale, { min: 4, max: 4 })} />} />
          <StatCard label={t("dash.totalDeposits")} value={<Usdt value={formatNumber(u.wallet.totalDeposited.toString(), locale)} />} />
        </div>
      )}

      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t("settings.profile")}</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              <dt className="text-muted">{t("auth.country")}</dt><dd>{u.profile?.country ?? "—"}</dd>
              <dt className="text-muted">{t("settings.phone")}</dt><dd className="num">{u.profile?.phone ?? "—"}</dd>
              <dt className="text-muted">{t("common.language")}</dt><dd>{u.profile?.locale ?? "—"}</dd>
              <dt className="text-muted">{t("admin.users.joined")}</dt><dd>{formatDateTime(u.createdAt, locale)}</dd>
              <dt className="text-muted">{t("admin.users.lastLogin")}</dt><dd>{u.lastLoginAt ? formatDateTime(u.lastLoginAt, locale) : "—"}</dd>
              <dt className="text-muted">E-mail</dt><dd>{u.emailVerifiedAt ? <Badge tone="success">{t("settings.emailVerified")}</Badge> : <Badge tone="warning">{t("settings.emailNotVerified")}</Badge>}</dd>
              <dt className="text-muted">{t("admin.users.twoFactor")}</dt><dd>{u.twoFactorEnabled ? t("settings.twoFactorOn") : t("settings.twoFactorOff")}</dd>
              <dt className="text-muted">{t("admin.users.failedLogins")}</dt><dd className="num">{u.failedLoginCount}</dd>
              <dt className="text-muted">{t("admin.users.lockedUntil")}</dt><dd>{u.lockedUntil && u.lockedUntil > new Date() ? formatDateTime(u.lockedUntil, locale) : "—"}</dd>
              {u.suspendedReason && <><dt className="text-muted">{t("admin.users.reason")}</dt><dd>{u.suspendedReason}</dd></>}
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("common.actions")}</CardTitle>{self && <CardDescription>{t("errors.CANNOT_MODIFY_SELF")}</CardDescription>}</CardHeader>
          <CardContent className="grid gap-5">
            {!self && (
              <div className="flex flex-wrap gap-2">
                {u.status === "ACTIVE" ? (
                  <AdminForm action={setUserStatusAction} hidden={{ userId: u.id, status: "SUSPENDED" }} columns={1} submitLabel={t("admin.users.suspend")} testId="suspend-user"
                    fields={[{ kind: "text", name: "reason", label: t("admin.users.reason"), maxLength: 300 }]} />
                ) : (
                  <ActionButton action={setUserStatusAction} fields={{ userId: u.id, status: "ACTIVE" }} label={t("admin.users.reactivate")} icon={<CheckCircle2 />} variant="default" />
                )}
              </div>
            )}
            {!u.emailVerifiedAt && <ActionButton action={markEmailVerifiedAction} fields={{ userId: u.id }} label={t("admin.users.verifyEmail")} icon={<MailCheck />} />}
            {!self && (
              <AdminForm action={setUserRoleAction} hidden={{ userId: u.id }} columns={1} submitLabel={t("admin.users.changeRole")}
                fields={[{ kind: "select", name: "role", label: t("admin.users.role"), defaultValue: u.role.name, options: ["USER", "SUPPORT", "ADMIN"].map((r) => ({ value: r, label: r })) }]} />
            )}
            {!self && can(me.role.name, "admin:finance") && (
              <div className="rounded-xl border border-border p-4">
                <p className="mb-1 text-sm font-semibold text-fg">{t("admin.users.adjust")}</p>
                <p className="mb-3 text-xs text-subtle">{t("admin.users.adjustHint")} {t("demo.figuresNotice")}</p>
                <AdminForm action={adjustBalanceAction} hidden={{ userId: u.id }} resetOnSuccess submitLabel={t("admin.users.adjust")}
                  fields={[
                    { kind: "text", name: "amount", label: t("admin.users.adjustAmount"), required: true, maxLength: 22, mono: true },
                    { kind: "text", name: "reason", label: t("admin.users.reason"), required: true, maxLength: 300 },
                  ]} />
              </div>
            )}
            {u.status === "SUSPENDED" && <p className="flex items-center gap-2 text-sm text-danger"><Ban className="size-4" aria-hidden />{t("status.SUSPENDED")}</p>}
          </CardContent>
        </Card>
      </div>

      <Card className="mb-6">
        <CardHeader><CardTitle>{t("admin.users.contracts")}</CardTitle></CardHeader>
        <CardContent>
          {u.plans.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
            <Table>
              <THead><TR><TH>{t("rewards.contract")}</TH><TH>{t("rewards.hashrate")}</TH><TH>{t("dash.started")}</TH><TH>{t("plans.duration")}</TH><TH className="text-end">{t("dash.earned")}</TH><TH>{t("common.status")}</TH></TR></THead>
              <TBody>
                {u.plans.map((c) => (
                  <TR key={c.id}>
                    <TD className="font-medium">{c.planName}</TD>
                    <TD className="num">{formatNumber(c.hashrateTh.toString(), locale, { min: 0, max: 2 })} TH/s</TD>
                    <TD className="text-xs">{formatDate(c.activatedAt, locale)}</TD>
                    <TD className="text-xs">{t("dash.progress", { done: c.daysCredited, total: c.durationDays })}</TD>
                    <TD className="num text-end">{formatUsdt(c.totalRewarded.toString(), locale, 4)}</TD>
                    <TD><StatusBadge status={c.status} t={t} /></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t("deposit.history")}</CardTitle></CardHeader>
          <CardContent>
            {u.deposits.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
              <Table><TBody>{u.deposits.map((d) => (
                <TR key={d.id}><TD><TxId id={d.txId} /></TD><TD className="num text-end">{usdt(d.amount)}</TD><TD><StatusBadge status={d.status} t={t} /></TD></TR>
              ))}</TBody></Table>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("withdraw.history")}</CardTitle></CardHeader>
          <CardContent>
            {u.withdrawals.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
              <Table><TBody>{u.withdrawals.map((w) => (
                <TR key={w.id}><TD><TxId id={w.txId} /></TD><TD className="num text-end">{usdt(w.amount)}</TD><TD><StatusBadge status={w.status} t={t} /></TD></TR>
              ))}</TBody></Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mb-6">
        <CardHeader><CardTitle>{t("admin.users.ledger")}</CardTitle></CardHeader>
        <CardContent><LedgerTable entries={u.ledgerEntries} t={t} locale={locale} /></CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t("admin.users.sessions")}</CardTitle></CardHeader>
        <CardContent>
          {u.sessions.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
            <ul className="divide-y divide-border text-sm">
              {u.sessions.map((s) => (
                <li key={s.id} className="flex flex-wrap justify-between gap-2 py-2"><span className="num text-muted">{s.ip ?? "—"}</span><span className="truncate text-xs text-subtle">{s.userAgent?.slice(0, 80)}</span><span className="text-xs">{formatDateTime(s.lastSeenAt, locale)}</span></li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
