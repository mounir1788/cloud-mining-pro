import Link from "next/link";
import { cn } from "@/lib/utils";

type T = (key: string) => string;

export function StatusFilter({ base, current, statuses, t }: { base: string; current?: string; statuses: string[]; t: T }) {
  const item = (value: string | undefined, label: string) => (
    <Link
      key={value ?? "all"}
      href={value ? `${base}?status=${value}` : base}
      className={cn("rounded-lg px-3 py-1.5 text-xs font-medium", current === value ? "bg-surface-3 text-fg" : "text-muted hover:bg-surface-2 hover:text-fg")}
    >
      {label}
    </Link>
  );
  return (
    <nav className="mb-4 flex flex-wrap gap-1" aria-label="Filter">
      {item(undefined, t("common.all"))}
      {statuses.map((s) => item(s, t(`status.${s}`)))}
    </nav>
  );
}
