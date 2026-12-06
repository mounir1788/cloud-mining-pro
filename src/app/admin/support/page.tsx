import Link from "next/link";
import { Check, MessageSquare } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader, StatusBadge, EmptyState } from "@/components/dashboard/ui";
import { ActionButton } from "@/components/admin/forms";
import { StatusFilter } from "@/components/admin/status-filter";
import { getI18n } from "@/i18n/server";
import { formatDateTime } from "@/i18n/format";
import { db } from "@/lib/db";
import { requirePermission } from "@/server/auth/current";
import { listContactMessages, listTickets } from "@/server/services/support";
import { markContactHandledAction } from "@/server/actions/admin";
import type { TicketStatus } from "@/generated/prisma/enums";

const STATUSES: TicketStatus[] = ["OPEN", "ANSWERED", "CLOSED"];

export default async function AdminSupportPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requirePermission("support:manage");
  const { t, locale } = await getI18n();
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status as TicketStatus) ? (sp.status as TicketStatus) : undefined;
  const [tickets, contacts] = await Promise.all([listTickets(db, status), listContactMessages(db)]);
  return (
    <>
      <PageHeader title={t("admin.support.title")} demo={false} />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t("admin.support.tickets")}</CardTitle></CardHeader>
          <CardContent>
            <StatusFilter base="/admin/support" current={status} statuses={STATUSES} t={t} />
            {tickets.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
              <ul className="divide-y divide-border" data-testid="admin-tickets">
                {tickets.map((tk) => (
                  <li key={tk.id}>
                    <Link href={`/admin/support/${tk.id}`} className="flex items-center justify-between gap-3 rounded-lg px-2 py-3 hover:bg-surface-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-fg">{tk.subject}</p>
                        <p className="flex items-center gap-1.5 text-xs text-subtle"><MessageSquare className="size-3" aria-hidden />{tk.user.email} · {formatDateTime(tk.updatedAt, locale)}</p>
                      </div>
                      <StatusBadge status={tk.status} t={t} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("admin.support.contact")}</CardTitle></CardHeader>
          <CardContent>
            {contacts.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
              <ul className="grid gap-3" data-testid="admin-contacts">
                {contacts.map((c) => (
                  <li key={c.id} className="rounded-xl border border-border p-4">
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium text-fg">{c.subject}</p>
                      {c.handled ? <Badge tone="success">{t("admin.support.handled")}</Badge> : <ActionButton action={markContactHandledAction} fields={{ id: c.id }} label={t("admin.support.markHandled")} icon={<Check />} />}
                    </div>
                    <p className="text-xs text-subtle">{t("admin.support.from")}: {c.name} &lt;{c.email}&gt; · {formatDateTime(c.createdAt, locale)}</p>
                    <p className="mt-2 whitespace-pre-line break-words text-sm text-muted">{c.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
