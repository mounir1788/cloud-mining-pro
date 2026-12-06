import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/dashboard/ui";
import { AdminForm } from "@/components/admin/forms";
import { getI18n } from "@/i18n/server";
import { LOCALES, LOCALE_LABELS } from "@/i18n/config";
import { db } from "@/lib/db";
import { requirePermission } from "@/server/auth/current";
import { CONTENT_KEYS, listContentBlocks } from "@/server/services/cms";
import { saveContentAction } from "@/server/actions/admin";

export default async function AdminContentPage() {
  await requirePermission("admin:cms");
  const { t } = await getI18n();
  const blocks = await listContentBlocks(db);
  const value = (key: string, locale: string) => blocks.find((b) => b.key === key && b.locale === locale)?.value ?? "";
  return (
    <>
      <PageHeader title={t("admin.content.title")} demo={false} />
      <Alert tone="info" className="mb-6">{t("admin.content.hint")}</Alert>
      <div className="grid gap-6">
        {CONTENT_KEYS.map((key) => (
          <Card key={key}>
            <CardHeader><CardTitle>{t(`admin.content.keys.${key}`)}</CardTitle><p className="num text-xs text-subtle">{key}</p></CardHeader>
            <CardContent className="grid gap-5 lg:grid-cols-3">
              {LOCALES.map((l) => (
                <AdminForm key={l} action={saveContentAction} hidden={{ key, locale: l }} columns={1}
                  fields={[{ kind: "textarea", name: "value", label: LOCALE_LABELS[l], defaultValue: value(key, l), maxLength: 5000, rows: 4, className: l === "ar" ? "[&_textarea]:text-right" : undefined }]} />
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
