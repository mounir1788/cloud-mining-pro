import Link from "next/link";
import { Check, X, CheckCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { PageHeader, Pagination, StatusBadge, TxId, EmptyState } from "@/components/dashboard/ui";
import { ActionButton } from "@/components/admin/forms";
import { StatusFilter } from "@/components/admin/status-filter";
import { getI18n } from "@/i18n/server";
import { formatDateTime, formatNumber, formatUsdt } from "@/i18n/format";
import { db } from "@/lib/db";
import { requirePermission } from "@/server/auth/current";
import { listWithdrawals } from "@/server/services/withdrawals";
import { reviewAction } from "@/server/actions/admin";
import type { WithdrawalStatus } from "@/generated/prisma/enums";

const STATUSES: WithdrawalStatus[] = ["PENDING", "APPROVED", "COMPLETED", "REJECTED"];

export default async function AdminWithdrawalsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  await requirePermission("admin:finance");
  const { t, locale, live } = await getI18n();
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status as WithdrawalStatus) ? (sp.status as WithdrawalStatus) : undefined;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const res = await listWithdrawals(db, { status, page });
  return (
    <>
      <PageHeader title={t("admin.nav.withdrawals")} subtitle={`${t("withdraw.notice")} ${t("demo.txNotice")}`} />
      <Card>
        <CardContent className="pt-5">
          <StatusFilter base="/admin/withdrawals" current={status} statuses={STATUSES} t={t} />
          {res.items.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
            <Table data-testid="admin-withdrawals">
              <THead><TR><TH>{t("common.date")}</TH><TH>{t("common.reference")}</TH><TH>{t("admin.review.user")}</TH><TH>{t("common.method")}</TH><TH className="text-end">{t("common.amount")}</TH><TH>{t("common.status")}</TH><TH>{t("common.actions")}</TH></TR></THead>
              <TBody>
                {res.items.map((w) => (
                  <TR key={w.id}>
                    <TD className="whitespace-nowrap text-xs text-muted">{formatDateTime(w.createdAt, locale)}</TD>
                    <TD><TxId id={w.txId} />{w.destinationLabel && <p className="text-[11px] text-subtle">{w.destinationLabel}</p>}</TD>
                    <TD className="text-xs"><Link href={`/admin/users/${w.userId}`} className="hover:underline">{w.user.email}</Link></TD>
                    <TD className="text-xs">
                      {w.method === "BARIDIMOB" ? t("withdraw.BARIDIMOB") : w.payoutNetwork ? t(`withdraw.networks.${w.payoutNetwork}`) : t(`withdraw.${w.method}`)}
                      {w.payoutAddress && <p className="num max-w-56 text-[11px] text-fg wrap-anywhere" dir="ltr" data-testid="payout-address">{w.method === "BARIDIMOB" ? "RIP " : ""}{w.payoutAddress}</p>}
                      {w.payoutName && <p className="max-w-56 text-[11px] text-fg" data-testid="payout-name">{w.payoutName}</p>}
                      {w.fiatAmount && <p className="num text-[11px] font-semibold text-warning" dir="ltr" data-testid="payout-fiat">{t("admin.review.toPay")}: {formatNumber(w.fiatAmount.toString(), locale)} {w.fiatCurrency} <span className="font-normal text-subtle">(1 USD = {w.exchangeRate ? Number(w.exchangeRate.toString()).toString() : "?"} {w.fiatCurrency})</span></p>}
                      {w.payoutReference && <p className="num max-w-56 text-[11px] text-accent-strong wrap-anywhere">{t("withdraw.reference")}: {w.payoutReference}</p>}
                    </TD>
                    <TD className="num text-end font-semibold">{formatUsdt(w.amount.toString(), locale)}</TD>
                    <TD>
                      <StatusBadge status={w.status} t={t} />
                      {w.reviewedBy && <p className="mt-1 text-[11px] text-subtle">{t("admin.review.reviewedBy")}: {w.reviewedBy.email}</p>}
                      {w.reviewNote && <p className="text-[11px] text-subtle">{w.reviewNote}</p>}
                    </TD>
                    <TD>
                      <div className="flex flex-wrap gap-1.5">
                        {w.status === "PENDING" && <ActionButton action={reviewAction} fields={{ op: "approveWithdrawal", id: w.id }} label={t("admin.review.approve")} icon={<Check />} variant="default" note testId={`approve-${w.txId}`} />}
                        {w.status === "APPROVED" && <ActionButton action={reviewAction} fields={{ op: "completeWithdrawal", id: w.id }} label={t("admin.review.complete")} icon={<CheckCheck />} variant="default" confirm reference={live} testId={`complete-${w.txId}`} />}
                        {(w.status === "PENDING" || w.status === "APPROVED") && <ActionButton action={reviewAction} fields={{ op: "rejectWithdrawal", id: w.id }} label={t("admin.review.reject")} icon={<X />} variant="danger" confirm />}
                        {(w.status === "COMPLETED" || w.status === "REJECTED") && "—"}
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
          <Pagination page={res.page} pages={res.pages} href={(p) => `/admin/withdrawals?page=${p}${status ? `&status=${status}` : ""}`} t={t} />
        </CardContent>
      </Card>
    </>
  );
}
