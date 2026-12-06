import Link from "next/link";
import { Check, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { PageHeader, Pagination, StatusBadge, TxId, EmptyState } from "@/components/dashboard/ui";
import { ActionButton } from "@/components/admin/forms";
import { StatusFilter } from "@/components/admin/status-filter";
import { getI18n } from "@/i18n/server";
import { formatDateTime, formatNumber, formatReceived, formatUsdt } from "@/i18n/format";
import { db } from "@/lib/db";
import { requirePermission } from "@/server/auth/current";
import { listDeposits } from "@/server/services/deposits";
import { reviewAction } from "@/server/actions/admin";
import type { DepositStatus } from "@/generated/prisma/enums";

const STATUSES: DepositStatus[] = ["PENDING", "CONFIRMED", "REJECTED"];

export default async function AdminDepositsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  await requirePermission("admin:finance");
  const { t, locale } = await getI18n();
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status as DepositStatus) ? (sp.status as DepositStatus) : undefined;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const res = await listDeposits(db, { status, page });
  return (
    <>
      <PageHeader title={t("admin.nav.deposits")} subtitle={t("demo.txNotice")} />
      <Card>
        <CardContent className="pt-5">
          <StatusFilter base="/admin/deposits" current={status} statuses={STATUSES} t={t} />
          {res.items.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
            <Table data-testid="admin-deposits">
              <THead><TR><TH>{t("common.date")}</TH><TH>{t("common.reference")}</TH><TH>{t("admin.review.user")}</TH><TH>{t("common.method")}</TH><TH className="text-end">{t("common.amount")}</TH><TH>{t("common.status")}</TH><TH>{t("common.actions")}</TH></TR></THead>
              <TBody>
                {res.items.map((d) => (
                  <TR key={d.id}>
                    <TD className="whitespace-nowrap text-xs text-muted">{formatDateTime(d.createdAt, locale)}</TD>
                    <TD><TxId id={d.txId} /></TD>
                    <TD className="text-xs"><Link href={`/admin/users/${d.userId}`} className="hover:underline">{d.user.email}</Link></TD>
                    <TD className="text-xs">
                      {t(`deposit.${d.method}`)}
                      {d.provider && <p className="num text-[11px] text-subtle wrap-anywhere">{d.provider} · {d.providerStatus ?? "—"}{d.providerPaymentId ? ` · #${d.providerPaymentId}` : ""}{d.actuallyPaid ? ` · ${d.actuallyPaid} ${d.payCurrency ?? ""}` : ""}</p>}
                      {d.txHash && <a href={`https://bscscan.com/tx/${d.txHash}`} target="_blank" rel="noopener noreferrer" className="num block break-all text-[11px] text-accent-strong hover:underline" dir="ltr">{d.txHash}</a>}
                      {d.fiatAmount && <span className="num block text-[11px] font-semibold text-warning" dir="ltr" data-testid="deposit-fiat">{formatNumber(d.fiatAmount.toString(), locale)} {d.fiatCurrency} (1 USD = {d.exchangeRate ? Number(d.exchangeRate.toString()).toString() : "?"})</span>}
                      {d.externalRef && <span className="num block text-[11px] text-muted" dir="ltr" data-testid="deposit-external-ref">{d.externalRef.replace(/^binance:/, "Binance #")}</span>}
                    </TD>
                    <TD className="num text-end font-semibold">{d.method === "CRYPTO_DIRECT" ? formatReceived(d.amount.toString(), locale) : formatUsdt(d.amount.toString(), locale)}</TD>
                    <TD>
                      <StatusBadge status={d.status} t={t} />
                      {d.reviewedBy && <p className="mt-1 text-[11px] text-subtle">{t("admin.review.reviewedBy")}: {d.reviewedBy.email}</p>}
                      {d.reviewNote && <p className="text-[11px] text-subtle">{d.reviewNote}</p>}
                    </TD>
                    <TD>
                      {d.status === "PENDING" ? (
                        <div className="flex flex-wrap gap-1.5">
                          {Number(d.amount) > 0 && <ActionButton action={reviewAction} fields={{ op: "confirmDeposit", id: d.id }} label={t("admin.review.confirm")} icon={<Check />} variant="default" note testId={`confirm-${d.txId}`} />}
                          <ActionButton action={reviewAction} fields={{ op: "rejectDeposit", id: d.id }} label={t("admin.review.reject")} icon={<X />} variant="danger" confirm />
                        </div>
                      ) : "—"}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
          <Pagination page={res.page} pages={res.pages} href={(p) => `/admin/deposits?page=${p}${status ? `&status=${status}` : ""}`} t={t} />
        </CardContent>
      </Card>
    </>
  );
}
