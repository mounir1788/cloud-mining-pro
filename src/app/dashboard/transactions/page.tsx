import type { Metadata } from "next";
import { Card, CardContent } from "@/components/ui/card";
import { Select } from "@/components/ui/form-controls";
import { Button } from "@/components/ui/button";
import { PageHeader, Pagination } from "@/components/dashboard/ui";
import { LedgerTable } from "@/components/dashboard/ledger-table";
import { getI18n } from "@/i18n/server";
import { db } from "@/lib/db";
import { requireUser } from "@/server/auth/current";
import { listLedger } from "@/server/services/ledger";
import { LedgerEntryType } from "@/generated/prisma/enums";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("tx.title") };
}

const TYPES = Object.values(LedgerEntryType);

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<{ page?: string; type?: string }> }) {
  const { user } = await requireUser();
  const { t, locale } = await getI18n();
  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const type = TYPES.includes(sp.type as LedgerEntryType) ? (sp.type as LedgerEntryType) : undefined;
  const ledger = await listLedger(db, user.id, { page, pageSize: 25, type });
  return (
    <>
      <PageHeader title={t("tx.title")} subtitle={t("tx.subtitle")} />
      <Card>
        <CardContent className="pt-5">
          <form method="get" className="mb-4 flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-xs text-muted">
              {t("common.type")}
              <Select name="type" defaultValue={type ?? ""} className="h-9 w-56">
                <option value="">{t("common.all")}</option>
                {TYPES.map((ty) => <option key={ty} value={ty}>{t(`tx.types.${ty}`)}</option>)}
              </Select>
            </label>
            <Button type="submit" size="sm" variant="secondary" className="h-9">{t("common.filter")}</Button>
          </form>
          <LedgerTable entries={ledger.items} t={t} locale={locale} />
          <Pagination page={ledger.page} pages={ledger.pages} href={(p) => `/dashboard/transactions?page=${p}${type ? `&type=${type}` : ""}`} t={t} />
          <p className="mt-4 text-xs text-demo">{t("demo.txNotice")}</p>
        </CardContent>
      </Card>
    </>
  );
}
