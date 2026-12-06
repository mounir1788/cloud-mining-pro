import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { formatDateTime, formatUsdt } from "@/i18n/format";
import type { Locale } from "@/i18n/config";
import { SignedAmount, TxId, EmptyState } from "./ui";

type T = (key: string, params?: Record<string, string | number>) => string;
type Entry = { id: string; txId: string; type: string; amount: { toString(): string }; lockedDelta: { toString(): string }; balanceAfter: { toString(): string }; lockedAfter: { toString(): string }; createdAt: Date };

export function LedgerTable({ entries, t, locale }: { entries: Entry[]; t: T; locale: Locale }) {
  if (entries.length === 0) return <EmptyState>{t("common.noData")}</EmptyState>;
  const fmt = (v: string) => formatUsdt(v, locale, 2);
  return (
    <Table data-testid="ledger-table">
      <THead>
        <TR>
          <TH>{t("common.date")}</TH>
          <TH>{t("tx.txId")}</TH>
          <TH>{t("common.type")}</TH>
          <TH className="text-end">{t("common.amount")}</TH>
          <TH className="text-end">{t("tx.balanceAfter")}</TH>
        </TR>
      </THead>
      <TBody>
        {entries.map((e) => {
          const amount = e.amount.toString();
          const locked = e.lockedDelta.toString();
          // WITHDRAWAL_COMPLETE only releases the locked amount: show that movement instead of 0.
          const shown = Number(amount) === 0 && Number(locked) !== 0 ? locked : amount;
          return (
            <TR key={e.id}>
              <TD className="whitespace-nowrap text-xs text-muted">{formatDateTime(e.createdAt, locale)}</TD>
              <TD><TxId id={e.txId} /></TD>
              <TD className="whitespace-nowrap">{t(`tx.types.${e.type}`)}</TD>
              <TD className="text-end"><SignedAmount value={shown} format={fmt} /></TD>
              <TD className="num text-end text-muted">{fmt(e.balanceAfter.toString())}</TD>
            </TR>
          );
        })}
      </TBody>
    </Table>
  );
}
