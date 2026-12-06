import { Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader, EmptyState } from "@/components/dashboard/ui";
import { ActionButton, AdminForm } from "@/components/admin/forms";
import { getI18n } from "@/i18n/server";
import { formatDateTime } from "@/i18n/format";
import { db } from "@/lib/db";
import { requirePermission } from "@/server/auth/current";
import { listAllAnnouncements } from "@/server/services/cms";
import { deleteAnnouncementAction, saveAnnouncementAction } from "@/server/actions/admin";

type T = (key: string) => string;
type Ann = { titleEn: string; titleAr: string; titleFr: string; bodyEn: string; bodyAr: string; bodyFr: string; level: string; isActive: boolean };

function fields(t: T, a?: Ann) {
  const ti = t("admin.announcements.titleField"), b = t("admin.announcements.body");
  return [
    { kind: "text" as const, name: "titleEn", label: `${ti} (EN)`, defaultValue: a?.titleEn, required: true, maxLength: 140 },
    { kind: "text" as const, name: "titleAr", label: `${ti} (AR)`, defaultValue: a?.titleAr, required: true, maxLength: 140, className: "[&_input]:text-right" },
    { kind: "text" as const, name: "titleFr", label: `${ti} (FR)`, defaultValue: a?.titleFr, required: true, maxLength: 140 },
    { kind: "textarea" as const, name: "bodyEn", label: `${b} (EN)`, defaultValue: a?.bodyEn, required: true, maxLength: 1000, rows: 2 },
    { kind: "textarea" as const, name: "bodyAr", label: `${b} (AR)`, defaultValue: a?.bodyAr, required: true, maxLength: 1000, rows: 2, className: "[&_textarea]:text-right" },
    { kind: "textarea" as const, name: "bodyFr", label: `${b} (FR)`, defaultValue: a?.bodyFr, required: true, maxLength: 1000, rows: 2 },
    { kind: "select" as const, name: "level", label: t("admin.announcements.level"), defaultValue: a?.level ?? "INFO", options: ["INFO", "SUCCESS", "WARNING"].map((v) => ({ value: v, label: t(`status.${v}`) === `status.${v}` ? v : t(`status.${v}`) })) },
    { kind: "checkbox" as const, name: "isActive", label: t("admin.announcements.active"), defaultChecked: a?.isActive ?? true },
  ];
}

export default async function AdminAnnouncementsPage() {
  await requirePermission("admin:cms");
  const { t, locale } = await getI18n();
  const items = await listAllAnnouncements(db);
  return (
    <>
      <PageHeader title={t("admin.announcements.title")} demo={false} />
      <div className="mb-8 grid gap-3">
        {items.length === 0 && <EmptyState>{t("common.noData")}</EmptyState>}
        {items.map((a) => (
          <details key={a.id} className="rounded-2xl border border-border bg-surface open:border-accent/40">
            <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-4">
              <span className="font-medium text-fg">{locale === "ar" ? a.titleAr : locale === "fr" ? a.titleFr : a.titleEn}</span>
              <span className="flex items-center gap-2 text-xs text-subtle">{formatDateTime(a.createdAt, locale)}<Badge tone={a.isActive ? "success" : "neutral"}>{a.isActive ? t("admin.announcements.active") : "—"}</Badge><Badge tone="info">{a.level}</Badge></span>
            </summary>
            <div className="grid gap-4 border-t border-border p-4">
              <AdminForm action={saveAnnouncementAction} hidden={{ id: a.id }} fields={fields(t, a)} columns={3} />
              <div className="flex justify-end"><ActionButton action={deleteAnnouncementAction} fields={{ id: a.id }} label={t("common.delete")} icon={<Trash2 />} variant="danger" confirm /></div>
            </div>
          </details>
        ))}
      </div>
      <Card>
        <CardHeader><CardTitle>{t("admin.announcements.new")}</CardTitle></CardHeader>
        <CardContent><AdminForm action={saveAnnouncementAction} fields={fields(t)} columns={3} resetOnSuccess /></CardContent>
      </Card>
    </>
  );
}
