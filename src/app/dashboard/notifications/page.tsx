import type { Metadata } from "next";
import { Bell, CheckCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader, EmptyState } from "@/components/dashboard/ui";
import { MarkAllReadButton } from "@/components/dashboard/mark-read";
import { getI18n } from "@/i18n/server";
import { formatDateTime } from "@/i18n/format";
import { db } from "@/lib/db";
import { requireUser } from "@/server/auth/current";
import { listNotifications } from "@/server/services/notifications";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("notifications.title") };
}

export default async function NotificationsPage() {
  const { user } = await requireUser();
  const { t, locale } = await getI18n();
  const items = await listNotifications(db, user.id, 100);
  const hasUnread = items.some((n) => !n.readAt);
  return (
    <>
      <PageHeader title={t("notifications.title")} demo={false} actions={hasUnread ? <MarkAllReadButton label={t("notifications.markAll")} icon={<CheckCheck />} /> : undefined} />
      <Card>
        <CardContent className="pt-5">
          {items.length === 0 ? <EmptyState>{t("notifications.empty")}</EmptyState> : (
            <ul className="divide-y divide-border" data-testid="notification-list">
              {items.map((n) => (
                <li key={n.id} className={cn("flex gap-3 px-1 py-3", !n.readAt && "font-medium")}>
                  <span className={cn("mt-1 inline-flex size-7 shrink-0 items-center justify-center rounded-full", n.readAt ? "bg-surface-2 text-subtle" : "bg-accent-soft text-accent-strong")}><Bell className="size-3.5" aria-hidden /></span>
                  <div className="min-w-0">
                    <p className="text-sm text-fg">{t(n.key, (n.params ?? {}) as Record<string, string | number>)}</p>
                    <p className="text-xs text-subtle">{formatDateTime(n.createdAt, locale)}</p>
                  </div>
                  {!n.readAt && <span className="ms-auto mt-2 size-2 shrink-0 rounded-full bg-accent" aria-label="unread" />}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
