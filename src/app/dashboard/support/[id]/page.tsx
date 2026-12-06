import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { PageHeader, StatusBadge } from "@/components/dashboard/ui";
import { TicketThread } from "@/components/support/ticket-thread";
import { ReplyForm, TicketStatusForm } from "@/components/support/ticket-forms";
import { getI18n } from "@/i18n/server";
import { db } from "@/lib/db";
import { requireUser } from "@/server/auth/current";
import { getTicket } from "@/server/services/support";
import { closeTicketAction, replyTicketAction } from "@/server/actions/support";

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await requireUser();
  const { t, locale } = await getI18n();
  const { id } = await params;
  const ticket = await getTicket(db, id, user.id); // ownership enforced (no IDOR)
  if (!ticket) notFound();
  return (
    <>
      <Link href="/dashboard/support" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft className="size-4 rtl:rotate-180" />{t("common.back")}</Link>
      <PageHeader title={ticket.subject} demo={false} actions={<><StatusBadge status={ticket.status} t={t} />{ticket.status !== "CLOSED" && <TicketStatusForm action={closeTicketAction} ticketId={ticket.id} />}</>} />
      <Card>
        <CardContent className="grid gap-6 pt-5">
          <TicketThread messages={ticket.messages} t={t} locale={locale} viewer="user" />
          {ticket.status === "CLOSED" ? <Alert tone="info">{t("support.closed")}</Alert> : <ReplyForm action={replyTicketAction} ticketId={ticket.id} />}
        </CardContent>
      </Card>
    </>
  );
}
