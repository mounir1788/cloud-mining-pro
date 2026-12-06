import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { PageHeader, Pagination, StatusBadge, EmptyState } from "@/components/dashboard/ui";
import { getI18n } from "@/i18n/server";
import { formatDateTime } from "@/i18n/format";
import { db } from "@/lib/db";
import { requirePermission } from "@/server/auth/current";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;

function Json({ value }: { value: unknown }) {
  if (value === null || value === undefined) return null;
  const text = JSON.stringify(value);
  return <code className="block max-w-xs truncate font-mono text-[11px] text-muted" title={text}>{text}</code>;
}

export default async function AdminLogsPage({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string; q?: string }> }) {
  await requirePermission("admin:logs");
  const { t, locale } = await getI18n();
  const sp = await searchParams;
  const tab = sp.tab === "system" ? "system" : "audit";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";

  const auditWhere = q ? { OR: [{ action: { contains: q } }, { actorEmail: { contains: q, mode: "insensitive" as const } }, { entityId: q }] } : {};
  const systemWhere = q ? { OR: [{ source: { contains: q } }, { message: { contains: q, mode: "insensitive" as const } }] } : {};
  const [audit, auditTotal, system, systemTotal] = await Promise.all([
    tab === "audit" ? db.auditLog.findMany({ where: auditWhere, orderBy: { createdAt: "desc" }, take: PAGE_SIZE, skip: (page - 1) * PAGE_SIZE }) : [],
    tab === "audit" ? db.auditLog.count({ where: auditWhere }) : 0,
    tab === "system" ? db.systemLog.findMany({ where: systemWhere, orderBy: { createdAt: "desc" }, take: PAGE_SIZE, skip: (page - 1) * PAGE_SIZE }) : [],
    tab === "system" ? db.systemLog.count({ where: systemWhere }) : 0,
  ]);
  const total = tab === "audit" ? auditTotal : systemTotal;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (p: number) => `/admin/logs?${new URLSearchParams({ tab, page: String(p), ...(q ? { q } : {}) })}`;

  return (
    <>
      <PageHeader title={t("admin.logs.title")} demo={false} />
      <Card>
        <CardContent className="pt-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <nav className="flex gap-1">
              {(["audit", "system"] as const).map((k) => (
                <Link key={k} href={`/admin/logs?tab=${k}`} className={cn("rounded-lg px-3 py-1.5 text-sm", tab === k ? "bg-surface-3 text-fg" : "text-muted hover:text-fg")}>{t(`admin.logs.${k}`)}</Link>
              ))}
            </nav>
            <form method="get" className="flex gap-2">
              <input type="hidden" name="tab" value={tab} />
              <input name="q" defaultValue={q} placeholder={t("common.search")} className="h-9 rounded-lg border border-border bg-bg/60 px-3 text-sm" />
            </form>
          </div>
          {tab === "audit" ? (
            audit.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
              <Table data-testid="audit-table">
                <THead><TR><TH>{t("common.date")}</TH><TH>{t("admin.logs.actor")}</TH><TH>{t("admin.logs.action")}</TH><TH>{t("admin.logs.entity")}</TH><TH>{t("admin.logs.changes")}</TH><TH>{t("admin.logs.ip")}</TH></TR></THead>
                <TBody>
                  {audit.map((a) => (
                    <TR key={a.id}>
                      <TD className="whitespace-nowrap text-xs text-muted">{formatDateTime(a.createdAt, locale)}</TD>
                      <TD className="text-xs">{a.actorEmail ?? "system"}</TD>
                      <TD className="num text-xs">{a.action}</TD>
                      <TD className="text-xs">{a.entityType}<p className="num text-[11px] text-subtle">{a.entityId}</p></TD>
                      <TD><Json value={a.before} /><Json value={a.after} /></TD>
                      <TD className="num text-xs text-subtle">{a.ip ?? "—"}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )
          ) : (
            system.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
              <Table data-testid="system-table">
                <THead><TR><TH>{t("common.date")}</TH><TH>{t("admin.logs.level")}</TH><TH>{t("admin.logs.source")}</TH><TH>{t("admin.logs.message")}</TH><TH /></TR></THead>
                <TBody>
                  {system.map((s) => (
                    <TR key={s.id}>
                      <TD className="whitespace-nowrap text-xs text-muted">{formatDateTime(s.createdAt, locale)}</TD>
                      <TD><StatusBadge status={s.level} t={t} /></TD>
                      <TD className="num text-xs">{s.source}</TD>
                      <TD className="text-xs">{s.message}</TD>
                      <TD><Json value={s.context} /></TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )
          )}
          <Pagination page={page} pages={pages} href={href} t={t} />
        </CardContent>
      </Card>
    </>
  );
}
