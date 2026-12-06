import type { ReactNode } from "react";
import { Cpu, Timer, Wallet, Sparkles, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatNumber, formatUsdt } from "@/i18n/format";
import type { Locale } from "@/i18n/config";
import { cn } from "@/lib/utils";

type T = (key: string, params?: Record<string, string | number>) => string;

export type PlanView = {
  id: string;
  name: string;
  description: string;
  hashrateTh: string;
  durationDays: number;
  priceUsdt: string;
  dailyRewardPerTh: string;
  estDaily: string;
  estTotal: string;
  isFeatured: boolean;
  /** live mode: estimates come from actual recorded earnings (if any) and sales are capped */
  live?: boolean;
  hasHistory?: boolean;
  soldOut?: boolean;
};

export function PlanCard({ plan, t, locale, action }: { plan: PlanView; t: T; locale: Locale; action?: ReactNode }) {
  const row = (icon: ReactNode, label: string, value: ReactNode) => (
    <div className="flex items-center justify-between gap-3 py-2.5 text-sm">
      <span className="flex min-w-0 items-center gap-2 text-muted">{icon}{label}</span>
      <span className="whitespace-nowrap text-end font-semibold text-fg">{value}</span>
    </div>
  );
  return (
    <article
      data-testid={`plan-${plan.name}`}
      className={cn(
        "relative flex flex-col rounded-2xl border bg-surface p-6 transition-transform duration-200 hover:-translate-y-0.5",
        plan.isFeatured ? "border-accent/50 glow-accent" : "border-border",
      )}
    >
      <div className="mb-4 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-xl font-bold text-fg">{plan.name}</h3>
          <p className="mt-1 text-sm text-muted">{plan.description}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          {!plan.live && <Badge tone="demo">{t("demo.short")}</Badge>}
          {plan.soldOut && <Badge tone="warning">{t("plans.soldOut")}</Badge>}
          {plan.isFeatured && <Badge tone="success"><Sparkles className="size-3" />{t("plans.featured")}</Badge>}
        </div>
      </div>
      <div className="mb-4 flex flex-wrap items-baseline gap-2">
        <span className="num text-4xl font-bold text-fg">{formatNumber(plan.hashrateTh, locale, { min: 0, max: 2 })}</span>
        <span className="text-lg font-semibold text-accent-strong">TH/s</span>
        {!plan.live && <span className="text-xs text-subtle">({t("demo.virtual")})</span>}
      </div>
      <div className="divide-y divide-border/70 border-y border-border/70">
        {row(<Timer className="size-4" />, t("plans.duration"), <><span className="num">{plan.durationDays}</span> {t("common.days")}</>)}
        {row(<Wallet className="size-4" />, t("plans.price"), <span className="num">{formatUsdt(plan.priceUsdt, locale)}</span>)}
        {plan.hasHistory === false ? (
          row(<Cpu className="size-4" />, t("plans.rate"), <span className="text-xs font-normal text-subtle">{t("plans.noHistory")}</span>)
        ) : (
          <>
            {row(<Cpu className="size-4" />, t("plans.rate"), <><span className="num">{formatNumber(plan.dailyRewardPerTh, locale, { min: 3, max: 6 })} USDT/TH</span> {t("common.perDay")}</>)}
            {row(<Sparkles className="size-4" />, t("plans.estDaily"), <span className="num">{formatUsdt(plan.estDaily, locale, 4)}</span>)}
            {row(<Sparkles className="size-4" />, t("plans.estTotal"), <span className="num">{formatUsdt(plan.estTotal, locale)}</span>)}
          </>
        )}
      </div>
      <p className={cn("mt-4 flex gap-2 rounded-lg p-2.5 text-[11px] font-semibold leading-snug", plan.live ? "bg-surface-2 text-muted" : "bg-demo/10 text-demo")}>
        <ShieldAlert className="size-4 shrink-0" aria-hidden />
        {t("demo.planNotice")}
      </p>
      {action && <div className="mt-auto pt-5">{plan.soldOut ? <p className="rounded-lg border border-border p-2.5 text-center text-sm font-semibold text-muted" data-testid={`soldout-${plan.name}`}>{t("plans.soldOut")}</p> : action}</div>}
    </article>
  );
}
