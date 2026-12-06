"use client";

import { useEffect, useState } from "react";
import { Activity, Cpu, PauseCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/i18n/client";

const DAY_MS = 86_400_000;

/**
 * Purely illustrative ticker: shows how an EXAMPLE contract accrues during the
 * current UTC day. It reads no user data and credits nothing — real (simulated)
 * credits are made only by the backend engine after the UTC day closes.
 */
export function LiveSimPreview({ planName, hashrateTh, dailyReward, paused }: { planName: string; hashrateTh: string; dailyReward: string; paused: boolean }) {
  const { t, num } = useI18n();
  const [fraction, setFraction] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setFraction((Date.now() % DAY_MS) / DAY_MS);
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  const accrued = fraction === null || paused ? 0 : Number(dailyReward) * fraction;

  return (
    <div className="relative rounded-2xl border border-border bg-surface/90 p-5 shadow-2xl backdrop-blur sm:p-6" data-testid="live-preview">
      <div className="mb-5 flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-fg">
          <Activity className="size-4 text-accent" aria-hidden />
          {t("home.liveCardTitle")}
        </p>
        <Badge tone="demo">{t("demo.short")}</Badge>
      </div>
      <p className="mb-1 text-xs text-subtle">{planName}</p>
      <div className="grid gap-4">
        <div className="rounded-xl bg-surface-2 p-4">
          <p className="flex items-center gap-2 text-xs text-muted"><Cpu className="size-3.5" aria-hidden />{t("home.liveCardHashrate")}</p>
          <p className="mt-1 text-2xl font-bold"><span className="num">{num(hashrateTh, 0)}</span> <span className="text-base text-accent-strong">TH/s</span></p>
        </div>
        <div className="rounded-xl bg-surface-2 p-4">
          <p className="text-xs text-muted">{t("home.liveCardToday")}</p>
          <p className="mt-1 text-2xl font-bold text-accent-strong" aria-live="off">
            <span className="num">{num(accrued, 6)}</span> <span className="text-sm text-muted">USDT</span>
          </p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((fraction ?? 0) * 100)} aria-label="UTC">
            <div className="h-full rounded-full bg-accent transition-[width] duration-1000" style={{ width: `${(fraction ?? 0) * 100}%` }} />
          </div>
          <p className="mt-2 text-[11px] text-subtle">{t("dash.accruingHint")}</p>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-surface-2 px-4 py-3 text-sm">
          <span className="text-muted">{t("home.liveCardStatus")}</span>
          {paused ? (
            <span className="flex items-center gap-1.5 font-semibold text-warning"><PauseCircle className="size-4" aria-hidden />{t("dash.statusPAUSED")}</span>
          ) : (
            <span className="flex items-center gap-2 font-semibold text-accent-strong"><span className="size-2 animate-pulse-dot rounded-full bg-accent" aria-hidden />{t("home.running")}</span>
          )}
        </div>
      </div>
      <p className="mt-4 text-[11px] leading-snug text-demo">{t("demo.figuresNotice")}</p>
    </div>
  );
}
