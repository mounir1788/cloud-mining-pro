import type { ReactNode } from "react";
import { isLiveMode } from "@/lib/mode";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type T = (key: string, params?: Record<string, string | number>) => string;

export function PageHeader({ title, subtitle, actions, demo = true }: { title: string; subtitle?: string; actions?: ReactNode; demo?: boolean }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight text-fg sm:text-3xl">{title}</h1>
          {demo && !isLiveMode() && <Badge tone="demo">DEMO</Badge>}
        </div>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, sub, icon, tone = "neutral", testId, className }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: "neutral" | "accent"; testId?: string; className?: string }) {
  return (
    <div className={cn("min-w-0 rounded-2xl border bg-surface p-4 sm:p-5", tone === "accent" ? "border-accent/40 glow-accent" : "border-border", className)} data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted">{label}</p>
        {icon && <span className="text-subtle [&_svg]:size-4" aria-hidden>{icon}</span>}
      </div>
      <p className="mt-2 break-words text-xl font-bold text-fg">{value}</p>
      {sub && <div className="mt-1 text-xs text-subtle">{sub}</div>}
    </div>
  );
}

const TONES: Record<string, "neutral" | "success" | "warning" | "danger" | "info"> = {
  PENDING: "warning", CONFIRMED: "success", REJECTED: "danger", APPROVED: "info", COMPLETED: "success",
  ACTIVE: "success", PAUSED: "warning", CANCELLED: "neutral", SUSPENDED: "danger",
  OPEN: "info", ANSWERED: "success", CLOSED: "neutral",
  SUCCESS: "success", FAILED: "danger", SKIPPED: "neutral", RUNNING: "info",
  SENT: "success", LOGGED: "warning", QUEUED: "info", INFO: "info", WARN: "warning", WARNING: "warning", ERROR: "danger",
};

export function StatusBadge({ status, t }: { status: string; t: T }) {
  return <Badge tone={TONES[status] ?? "neutral"} data-status={status}>{t(`status.${status}`)}</Badge>;
}

/** Signed demo amount: green for credits, neutral-red for debits. */
export function SignedAmount({ value, format }: { value: string; format: (v: string) => string }) {
  const n = Number(value);
  const cls = n > 0 ? "text-accent-strong" : n < 0 ? "text-danger" : "text-muted";
  return <span className={cn("num font-semibold", cls)}>{n > 0 ? "+" : n < 0 ? "−" : ""}{format(String(Math.abs(n)))}</span>;
}

export function Pagination({ page, pages, href, t }: { page: number; pages: number; href: (p: number) => string; t: T }) {
  if (pages <= 1) return null;
  return (
    <nav className="mt-4 flex items-center justify-between gap-3 text-sm" aria-label="Pagination">
      <span className="text-muted">{t("common.page", { page, pages })}</span>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link href={href(page - 1)} className="inline-flex h-9 items-center gap-1 rounded-lg border border-border px-3 text-fg hover:bg-surface-2"><ChevronLeft className="size-4 rtl:rotate-180" />{t("common.previous")}</Link>
        ) : <span />}
        {page < pages && (
          <Link href={href(page + 1)} className="inline-flex h-9 items-center gap-1 rounded-lg border border-border px-3 text-fg hover:bg-surface-2">{t("common.next")}<ChevronRight className="size-4 rtl:rotate-180" /></Link>
        )}
      </div>
    </nav>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted">{children}</p>;
}

export function TxId({ id }: { id: string }) {
  return <span className="num text-xs text-muted" title={id}>{id}</span>;
}

/** Big number + small currency unit (keeps long demo amounts readable in narrow cards). */
export function Usdt({ value, unit = "USDT" }: { value: string; unit?: string }) {
  return <span className="whitespace-nowrap"><span className="num">{value}</span> <span className="text-xs font-semibold text-muted">{unit}</span></span>;
}
