import Link from "next/link";
import { Search } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form-controls";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { PageHeader, Pagination, StatusBadge, EmptyState } from "@/components/dashboard/ui";
import { getI18n } from "@/i18n/server";
import { formatDate, formatUsdt } from "@/i18n/format";
import { db } from "@/lib/db";
import { requirePermission } from "@/server/auth/current";
import { listUsers } from "@/server/services/admin-users";

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  await requirePermission("admin:users");
  const { t, locale } = await getI18n();
  const sp = await searchParams;
  const status = sp.status === "ACTIVE" || sp.status === "SUSPENDED" ? sp.status : undefined;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const res = await listUsers(db, { q, status, page });
  const qs = (p: number) => `/admin/users?${new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}), page: String(p) })}`;
  return (
    <>
      <PageHeader title={t("admin.users.title")} demo={false} />
      <Card>
        <CardContent className="pt-5">
          <form method="get" className="mb-4 flex flex-wrap gap-2">
            <Input name="q" defaultValue={q} placeholder={t("admin.users.searchPlaceholder")} className="h-9 max-w-xs" aria-label={t("common.search")} />
            <Select name="status" defaultValue={status ?? ""} className="h-9 w-40" aria-label={t("common.status")}>
              <option value="">{t("common.all")}</option>
              <option value="ACTIVE">{t("status.ACTIVE")}</option>
              <option value="SUSPENDED">{t("status.SUSPENDED")}</option>
            </Select>
            <Button type="submit" size="sm" variant="secondary" className="h-9"><Search />{t("common.search")}</Button>
          </form>
          {res.items.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
            <Table data-testid="users-table">
              <THead>
                <TR><TH>{t("common.email")}</TH><TH>{t("admin.users.role")}</TH><TH>{t("common.status")}</TH><TH className="text-end">{t("admin.users.balance")}</TH><TH>{t("admin.users.joined")}</TH><TH>{t("admin.users.lastLogin")}</TH><TH /></TR>
              </THead>
              <TBody>
                {res.items.map((u) => (
                  <TR key={u.id}>
                    <TD>
                      <p className="font-medium">{u.profile?.fullName ?? "—"}</p>
                      <p className="text-xs text-subtle">{u.email} {!u.emailVerifiedAt && <Badge tone="warning" className="ms-1">{t("settings.emailNotVerified")}</Badge>} {u.twoFactorEnabled && <Badge tone="success" className="ms-1">2FA</Badge>}</p>
                    </TD>
                    <TD><Badge tone={u.role.name === "ADMIN" ? "info" : "neutral"}>{u.role.name}</Badge></TD>
                    <TD><StatusBadge status={u.status} t={t} /></TD>
                    <TD className="num text-end">{u.wallet ? formatUsdt(u.wallet.availableBalance.toString(), locale) : "—"}</TD>
                    <TD className="whitespace-nowrap text-xs">{formatDate(u.createdAt, locale)}</TD>
                    <TD className="whitespace-nowrap text-xs">{u.lastLoginAt ? formatDate(u.lastLoginAt, locale) : "—"}</TD>
                    <TD><Link href={`/admin/users/${u.id}`} className="text-sm font-semibold text-accent-strong hover:underline">{t("admin.users.view")}</Link></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
          <Pagination page={res.page} pages={res.pages} href={qs} t={t} />
        </CardContent>
      </Card>
    </>
  );
}
