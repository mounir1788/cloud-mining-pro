"use client";

import { useI18n } from "@/i18n/client";
import { BarSeriesChart, SERIES } from "@/components/dashboard/charts";

type Row = { day: string; registrations: number; rewards: string; deposits: string; withdrawals: string };

export function AdminCharts({ series }: { series: Row[] }) {
  const { t, live } = useI18n();
  const sub = live ? t("dash.charts.last30") : `${t("dash.charts.last30")} · ${t("demo.simulated")}`;
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <BarSeriesChart testId="admin-chart-registrations" title={t("admin.overview.registrations")} subtitle={t("dash.charts.last30")} rows={series}
        series={[{ key: "registrations", label: t("admin.overview.registrations"), color: SERIES.s1, dp: 0 }]} />
      <BarSeriesChart testId="admin-chart-flows" title={t("admin.overview.flows")} subtitle={sub} rows={series}
        series={[
          { key: "deposits", label: t("dash.charts.deposits"), color: SERIES.s1 },
          { key: "withdrawals", label: t("dash.charts.withdrawals"), color: SERIES.s2 },
        ]} />
      <BarSeriesChart testId="admin-chart-rewards" title={t("admin.overview.rewards")} subtitle={sub} rows={series}
        series={[{ key: "rewards", label: t("admin.overview.rewards"), color: SERIES.single }]} />
    </div>
  );
}
