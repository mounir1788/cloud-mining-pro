import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/dashboard/ui";
import { AdminForm } from "@/components/admin/forms";
import { getI18n } from "@/i18n/server";
import { formatNumber, formatUsdt } from "@/i18n/format";
import { db } from "@/lib/db";
import { requirePermission } from "@/server/auth/current";
import { listAllPlans, WELCOME_PLAN_SLUG } from "@/server/services/plans";
import { savePlanAction } from "@/server/actions/admin";

type T = (key: string) => string;

function planFields(t: T, p?: { slug: string; name: string; descriptionEn: string; descriptionAr: string; descriptionFr: string; hashrateTh: { toString(): string }; durationDays: number; priceUsdt: { toString(): string }; dailyRewardPerTh: { toString(): string }; isActive: boolean; isFeatured: boolean; salesOpen: boolean; sortOrder: number }) {
  return [
    { kind: "text" as const, name: "name", label: t("admin.plans.name"), defaultValue: p?.name, required: true, maxLength: 60 },
    { kind: "text" as const, name: "slug", label: t("admin.plans.slug"), defaultValue: p?.slug, required: true, maxLength: 40, mono: true },
    { kind: "number" as const, name: "hashrateTh", label: t("admin.plans.hashrate"), defaultValue: p?.hashrateTh.toString(), required: true, mono: true },
    { kind: "number" as const, name: "durationDays", label: t("admin.plans.duration"), defaultValue: p ? String(p.durationDays) : undefined, required: true, mono: true },
    { kind: "number" as const, name: "priceUsdt", label: t("admin.plans.price"), defaultValue: p?.priceUsdt.toString(), required: true, mono: true },
    { kind: "number" as const, name: "dailyRewardPerTh", label: t("admin.plans.rate"), defaultValue: p?.dailyRewardPerTh.toString(), required: true, mono: true },
    { kind: "number" as const, name: "sortOrder", label: t("admin.plans.sortOrder"), defaultValue: p ? String(p.sortOrder) : "0", mono: true },
    { kind: "checkbox" as const, name: "isActive", label: t("admin.plans.active"), defaultChecked: p?.isActive ?? true },
    { kind: "checkbox" as const, name: "isFeatured", label: t("admin.plans.featured"), defaultChecked: p?.isFeatured ?? false },
    { kind: "checkbox" as const, name: "salesOpen", label: t("admin.plans.salesOpen"), defaultChecked: p?.salesOpen ?? true },
    { kind: "textarea" as const, name: "descriptionEn", label: t("admin.plans.descEn"), defaultValue: p?.descriptionEn, maxLength: 500, rows: 2 },
    { kind: "textarea" as const, name: "descriptionAr", label: t("admin.plans.descAr"), defaultValue: p?.descriptionAr, maxLength: 500, rows: 2, className: "[&_textarea]:text-right" },
    { kind: "textarea" as const, name: "descriptionFr", label: t("admin.plans.descFr"), defaultValue: p?.descriptionFr, maxLength: 500, rows: 2 },
  ];
}

export default async function AdminPlansPage() {
  await requirePermission("admin:plans");
  const { t, locale } = await getI18n();
  const plans = await listAllPlans(db);
  return (
    <>
      <PageHeader title={t("admin.plans.title")} subtitle={t("admin.plans.editNote")} />
      <p className="mb-6 rounded-xl border border-demo/40 bg-demo/5 p-3 text-xs font-semibold text-demo">{t("demo.planNotice")}</p>
      <div className="grid gap-4">
        {plans.map((p) => (
          <details key={p.id} className="group rounded-2xl border border-border bg-surface open:border-accent/40" data-testid={`admin-plan-${p.slug}`}>
            <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-fg">{p.name}</span>
                <span className="num text-xs text-subtle">{p.slug}</span>
                <Badge tone={p.isActive ? "success" : "neutral"}>{p.isActive ? t("admin.plans.active") : t("status.PAUSED")}</Badge>
                {p.isFeatured && <Badge tone="info">{t("admin.plans.featured")}</Badge>}
                {!p.salesOpen && <Badge tone="warning">{t("admin.plans.salesClosed")}</Badge>}
                {p.slug === WELCOME_PLAN_SLUG && <Badge tone="success">{t("admin.plans.welcomeBadge")}</Badge>}
              </div>
              <div className="num flex flex-wrap gap-4 text-xs text-muted">
                <span>{formatNumber(p.hashrateTh.toString(), locale, { min: 0, max: 4 })} TH/s</span>
                <span>{p.durationDays} {t("common.days")}</span>
                <span>{formatUsdt(p.priceUsdt.toString(), locale)}</span>
                <span>{formatNumber(p.dailyRewardPerTh.toString(), locale, { min: 3, max: 8 })}/TH</span>
                <span>{t("admin.plans.contractsCount")}: {p._count.contracts}</span>
              </div>
            </summary>
            <div className="border-t border-border p-5">
              {p.slug === WELCOME_PLAN_SLUG && <p className="mb-4 rounded-lg bg-accent/10 p-3 text-xs text-accent-strong">{t("admin.plans.welcomeHint")}</p>}
              <AdminForm action={savePlanAction} hidden={{ id: p.id }} fields={planFields(t, p)} columns={3} />
            </div>
          </details>
        ))}
      </div>
      <Card className="mt-8">
        <CardHeader><CardTitle>{t("admin.plans.new")}</CardTitle><CardDescription>{t("admin.plans.editNote")}</CardDescription></CardHeader>
        <CardContent><AdminForm action={savePlanAction} fields={planFields(t)} columns={3} resetOnSuccess testId="create-plan" /></CardContent>
      </Card>
    </>
  );
}
