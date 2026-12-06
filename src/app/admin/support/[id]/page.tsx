import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader, StatusBadge } from "@/components/dashboard/ui";
import { TicketThread } from "@/components/support/ticket-thread";
import { ReplyForm, TicketStatusForm } from "@/components/support/ticket-forms";
import { getI18n } from "@/i18n/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/server/auth/current";
import { getTicket } from "@/server/services/support";
import { staffReplyAction, staffTicketStatusAction } from "@/server/actions/admin";

export default async function AdminTicketPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("support:manage");
  const { t, locale } = await getI18n();
  const { id } = await params;
  const ticket = await getTicket(db, id);
  if (!ticket) notFound();
  return (
    <>
      <Link href="/admin/support" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft className="size-4 rtl:rotate-180" />{t("common.back")}</Link>
      <PageHeader title={ticket.subject} subtitle={ticket.user.email} demo={false}
        actions={<><StatusBadge status={ticket.status} t={t} /><TicketStatusForm action={staffTicketStatusAction} ticketId={ticket.id} statuses={["OPEN", "ANSWERED", "CLOSED"]} current={ticket.status} /></>} />
      <Card>
        <CardContent className="grid gap-6 pt-5">
          <TicketThread messages={ticket.messages} t={t} locale={locale} viewer="staff" />
          <ReplyForm action={staffReplyAction} ticketId={ticket.id} />
        </CardContent>
      </Card>
    </>
  );
}
