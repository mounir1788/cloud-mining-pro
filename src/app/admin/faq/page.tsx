import { Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader, EmptyState } from "@/components/dashboard/ui";
import { ActionButton, AdminForm } from "@/components/admin/forms";
import { getI18n } from "@/i18n/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/server/auth/current";
import { listAllFaqs } from "@/server/services/cms";
import { deleteFaqAction, saveFaqAction } from "@/server/actions/admin";

type T = (key: string) => string;
type Faq = { questionEn: string; answerEn: string; questionAr: string; answerAr: string; questionFr: string; answerFr: string; sortOrder: number; isPublished: boolean };

function faqFields(t: T, f?: Faq) {
  const q = t("admin.faq.question"), a = t("admin.faq.answer");
  return [
    { kind: "text" as const, name: "questionEn", label: `${q} (EN)`, defaultValue: f?.questionEn, required: true, maxLength: 300 },
    { kind: "textarea" as const, name: "answerEn", label: `${a} (EN)`, defaultValue: f?.answerEn, required: true, maxLength: 3000 },
    { kind: "text" as const, name: "questionAr", label: `${q} (AR)`, defaultValue: f?.questionAr, required: true, maxLength: 300, className: "[&_input]:text-right" },
    { kind: "textarea" as const, name: "answerAr", label: `${a} (AR)`, defaultValue: f?.answerAr, required: true, maxLength: 3000, className: "[&_textarea]:text-right" },
    { kind: "text" as const, name: "questionFr", label: `${q} (FR)`, defaultValue: f?.questionFr, required: true, maxLength: 300 },
    { kind: "textarea" as const, name: "answerFr", label: `${a} (FR)`, defaultValue: f?.answerFr, required: true, maxLength: 3000 },
    { kind: "number" as const, name: "sortOrder", label: t("admin.faq.order"), defaultValue: f ? String(f.sortOrder) : "0", mono: true },
    { kind: "checkbox" as const, name: "isPublished", label: t("admin.faq.published"), defaultChecked: f?.isPublished ?? true },
  ];
}

export default async function AdminFaqPage() {
  await requirePermission("admin:cms");
  const { t, locale } = await getI18n();
  const faqs = await listAllFaqs(db);
  const q = (f: Faq) => (locale === "ar" ? f.questionAr : locale === "fr" ? f.questionFr : f.questionEn);
  return (
    <>
      <PageHeader title={t("admin.faq.title")} demo={false} />
      <div className="mb-8 grid gap-3">
        {faqs.length === 0 && <EmptyState>{t("common.noData")}</EmptyState>}
        {faqs.map((f) => (
          <details key={f.id} className="rounded-2xl border border-border bg-surface open:border-accent/40">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4">
              <span className="font-medium text-fg"><span className="num me-2 text-xs text-subtle">#{f.sortOrder}</span>{q(f)}</span>
              <Badge tone={f.isPublished ? "success" : "neutral"}>{f.isPublished ? t("admin.faq.published") : "—"}</Badge>
            </summary>
            <div className="grid gap-4 border-t border-border p-4">
              <AdminForm action={saveFaqAction} hidden={{ id: f.id }} fields={faqFields(t, f)} columns={1} />
              <div className="flex justify-end"><ActionButton action={deleteFaqAction} fields={{ id: f.id }} label={t("common.delete")} icon={<Trash2 />} variant="danger" confirm /></div>
            </div>
          </details>
        ))}
      </div>
      <Card>
        <CardHeader><CardTitle>{t("admin.faq.new")}</CardTitle></CardHeader>
        <CardContent><AdminForm action={saveFaqAction} fields={faqFields(t)} columns={1} resetOnSuccess /></CardContent>
      </Card>
    </>
  );
}
