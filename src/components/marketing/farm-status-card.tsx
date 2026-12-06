import { Cpu, Gauge, Server } from "lucide-react";
import { formatNumber, formatUsdt } from "@/i18n/format";
import type { Locale } from "@/i18n/config";

type T = (key: string, params?: Record<string, string | number>) => string;

export type FarmStatus = {
  capacityTh: string;
  availableTh: string;
  lastDay: string | null;
  lastPerTh: string | null;
};

/** Live mode hero card: only figures that exist in the database (capacity and recorded earnings). */
export function FarmStatusCard({ farm, t, locale }: { farm: FarmStatus; t: T; locale: Locale }) {
  const row = (icon: React.ReactNode, label: string, value: React.ReactNode, testId: string) => (
    <div className="rounded-xl bg-surface-2 p-4" data-testid={testId}>
      <p className="flex items-center gap-2 text-xs text-muted">{icon}{label}</p>
      <p className="mt-1 text-2xl font-bold text-fg">{value}</p>
    </div>
  );
  return (
    <div className="rounded-2xl border border-border bg-surface/90 p-5 shadow-2xl backdrop-blur sm:p-6" data-testid="farm-status">
      <p className="mb-5 flex items-center gap-2 text-sm font-semibold text-fg"><Server className="size-4 text-accent" aria-hidden />{t("live.farmTitle")}</p>
      <div className="grid gap-4">
        {row(<Cpu className="size-3.5" aria-hidden />, t("live.farmCapacity"), <><span className="num">{formatNumber(farm.capacityTh, locale, { min: 0, max: 2 })}</span> <span className="text-base text-accent-strong">TH/s</span></>, "farm-capacity")}
        {row(<Gauge className="size-3.5" aria-hidden />, t("live.farmAvailable"), <><span className="num">{formatNumber(farm.availableTh, locale, { min: 0, max: 2 })}</span> <span className="text-base text-accent-strong">TH/s</span></>, "farm-available")}
        {row(<Gauge className="size-3.5" aria-hidden />, farm.lastDay ? t("live.farmLastDay", { day: farm.lastDay }) : t("live.farmLastDayNone"),
          farm.lastPerTh ? <span className="num text-xl">{formatUsdt(farm.lastPerTh, locale, 6)} / TH</span> : <span className="text-sm font-normal text-subtle">{t("plans.noHistory")}</span>, "farm-last")}
      </div>
      <p className="mt-4 text-[11px] leading-snug text-subtle">{t("demo.figuresNotice")}</p>
    </div>
  );
}
