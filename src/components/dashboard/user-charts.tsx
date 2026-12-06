"use client";

import { useI18n } from "@/i18n/client";
import { AreaSeriesChart, BarSeriesChart, LineSeriesChart, SERIES } from "./charts";

type ChartData = {
  balanceHistory: { day: string; balance: string }[];
  dailyRewards: { day: string; reward: string }[];
  miningActivity: { day: string; hashrate: string; contracts: number }[];
  transactions: { day: string; deposits: string; withdrawals: string; plans: string; rewards: string }[];
};

export function UserCharts({ data }: { data: ChartData }) {
  const { t, live } = useI18n();
  const sub = live ? t("dash.charts.last30") : `${t("dash.charts.last30")} · ${t("demo.simulated")}`;
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <AreaSeriesChart testId="chart-balance" title={t("dash.charts.balance")} subtitle={sub} rows={data.balanceHistory}
        series={{ key: "balance", label: t("dash.charts.balanceSeries"), color: SERIES.single }} />
      <BarSeriesChart testId="chart-rewards" title={t("dash.charts.rewards")} subtitle={sub} rows={data.dailyRewards}
        series={[{ key: "reward", label: t("dash.charts.rewardSeries"), color: SERIES.single, dp: 4 }]} />
      <LineSeriesChart testId="chart-activity" title={t("dash.charts.activity")} subtitle={sub} rows={data.miningActivity}
        series={{ key: "hashrate", label: t("dash.charts.hashrateSeries"), color: SERIES.s1 }} />
      <BarSeriesChart testId="chart-transactions" title={t("dash.charts.transactions")} subtitle={sub} rows={data.transactions}
        series={[
          { key: "deposits", label: t("dash.charts.deposits"), color: SERIES.s1 },
          { key: "withdrawals", label: t("dash.charts.withdrawals"), color: SERIES.s2 },
          { key: "plans", label: t("dash.charts.plans"), color: SERIES.s3 },
          { key: "rewards", label: t("dash.charts.rewardsSeries"), color: SERIES.s4 },
        ]} />
    </div>
  );
}
