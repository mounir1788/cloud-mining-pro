import { Card, CardContent } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { PageHeader, Pagination, StatusBadge, EmptyState } from "@/components/dashboard/ui";
import { getI18n } from "@/i18n/server";
import { formatDateTime } from "@/i18n/format";
import { db } from "@/lib/db";
import { smtpConfigured } from "@/lib/env";
import { requirePermission } from "@/server/auth/current";

const PAGE_SIZE = 25;

export default async function AdminEmailsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requirePermission("admin:logs");
  const { t, locale } = await getI18n();
  const page = Math.max(1, Number.parseInt((await searchParams).page ?? "1", 10) || 1);
  const [items, total] = await Promise.all([
    db.emailOutbox.findMany({ orderBy: { createdAt: "desc" }, take: PAGE_SIZE, skip: (page - 1) * PAGE_SIZE }),
    db.emailOutbox.count(),
  ]);
  return (
    <>
      <PageHeader title={t("admin.emails.title")} subtitle={t("admin.emails.hint")} demo={false} />
      {!smtpConfigured() && <Alert tone="warning" className="mb-4">{t("auth.mailNotConfigured")}</Alert>}
      <Card>
        <CardContent className="pt-5">
          {items.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
            <ul className="grid grid-cols-1 gap-3" data-testid="email-outbox">
              {items.map((m) => (
                <li key={m.id} className="min-w-0">
                  <details className="rounded-xl border border-border p-4">
                    <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-fg">{m.subject}</span>
                        <span className="block text-xs text-subtle wrap-anywhere">{t("admin.emails.to")}: {m.to} · {formatDateTime(m.createdAt, locale)}</span>
                      </span>
                      <StatusBadge status={m.status} t={t} />
                    </summary>
                    <pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-surface-2 p-3 font-mono text-xs text-muted">{m.text}</pre>
                    {m.error && <p className="mt-2 text-xs text-danger">{m.error}</p>}
                  </details>
                </li>
              ))}
            </ul>
          )}
          <Pagination page={page} pages={Math.max(1, Math.ceil(total / PAGE_SIZE))} href={(p) => `/admin/emails?page=${p}`} t={t} />
        </CardContent>
      </Card>
    </>
  );
}
