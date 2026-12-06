import type { Metadata } from "next";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader, StatusBadge, EmptyState } from "@/components/dashboard/ui";
import { NewTicketForm } from "@/components/support/ticket-forms";
import { getI18n } from "@/i18n/server";
import { formatDateTime } from "@/i18n/format";
import { db } from "@/lib/db";
import { requireUser } from "@/server/auth/current";
import { listUserTickets } from "@/server/services/support";
import { createTicketAction } from "@/server/actions/support";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("support.title") };
}

export default async function SupportPage() {
  const { user } = await requireUser();
  const { t, locale } = await getI18n();
  const tickets = await listUserTickets(db, user.id);
  return (
    <>
      <PageHeader title={t("support.title")} subtitle={t("support.subtitle")} demo={false} />
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader><CardTitle>{t("dash.nav.support")}</CardTitle></CardHeader>
          <CardContent>
            {tickets.length === 0 ? <EmptyState>{t("support.noTickets")}</EmptyState> : (
              <ul className="divide-y divide-border" data-testid="ticket-list">
                {tickets.map((tk) => (
                  <li key={tk.id}>
                    <Link href={`/dashboard/support/${tk.id}`} className="flex items-center justify-between gap-3 rounded-lg px-2 py-3 hover:bg-surface-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-fg">{tk.subject}</p>
                        <p className="flex items-center gap-1.5 text-xs text-subtle"><MessageSquare className="size-3" aria-hidden />{t("support.messages", { count: tk._count.messages })} · {t("support.lastUpdate")}: {formatDateTime(tk.updatedAt, locale)}</p>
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
          <CardHeader><CardTitle>{t("support.newTicket")}</CardTitle></CardHeader>
          <CardContent><NewTicketForm action={createTicketAction} /></CardContent>
        </Card>
      </div>
    </>
  );
}
