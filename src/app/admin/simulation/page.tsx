import Link from "next/link";
import { Pause, Play, Trash2 } from "lucide-react";
import { RecordEarningsForm, AntpoolTest } from "@/components/admin/live-forms";
import { antpoolConfigured, bscDirectConfigured, gatewayConfigured } from "@/lib/env";
import { isoDate, lastClosedDay } from "@/lib/dates";
import { capacityStatus, listPoolEarnings } from "@/server/services/pool-earnings";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { PageHeader, StatusBadge, EmptyState } from "@/components/dashboard/ui";
import { ActionButton, RunEngineButton, SettingRow } from "@/components/admin/forms";
import { getI18n } from "@/i18n/server";
import { formatDate, formatDateTime, formatNumber, formatUsdt } from "@/i18n/format";
import { db } from "@/lib/db";
import { requirePermission } from "@/server/auth/current";
import { getSettings } from "@/server/services/settings";
import { listRuns } from "@/server/services/simulation";
import { antpoolTestAction, contractAction, deleteEarningsAction, recordEarningsAction, runSimulationNowAction, setSimulationPausedAction, updateSettingAction } from "@/server/actions/admin";

export default async function AdminSimulationPage() {
  await requirePermission("admin:simulation");
  const { t, locale, live } = await getI18n();
  const [capacity, earnings] = live ? await Promise.all([capacityStatus(db), listPoolEarnings(db, 60)]) : [null, []];
  const [settings, runs, contracts] = await Promise.all([
    getSettings(db),
    listRuns(db, 30),
    db.userMiningPlan.findMany({ where: { status: { in: ["ACTIVE", "PAUSED"] } }, orderBy: { activatedAt: "desc" }, take: 200, include: { user: { select: { email: true } } } }),
  ]);
  const paused = settings["simulation.paused"];
  const tick = Number(process.env.SIMULATION_TICK_SECONDS ?? 300);
  return (
    <>
      <PageHeader title={t("admin.simulation.title")} subtitle={t("admin.simulation.schedule", { seconds: tick })} />
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t("admin.simulation.state")}</CardTitle></CardHeader>
          <CardContent className="grid gap-4">
            <p className="flex items-center gap-2 text-lg font-semibold" data-testid="engine-state">
              {paused ? <Pause className="size-5 text-warning" aria-hidden /> : <span className="size-2.5 animate-pulse-dot rounded-full bg-accent" aria-hidden />}
              <span className={paused ? "text-warning" : "text-accent-strong"}>{paused ? t("status.PAUSED") : t("status.RUNNING")}</span>
            </p>
            {paused && <Alert tone="warning">{t("admin.simulation.pausedInfo")}</Alert>}
            <div className="flex flex-wrap gap-2">
              {paused ? (
                <ActionButton action={setSimulationPausedAction} fields={{ paused: "false" }} label={t("admin.simulation.resume")} icon={<Play />} variant="default" confirm testId="resume-sim" />
              ) : (
                <ActionButton action={setSimulationPausedAction} fields={{ paused: "true" }} label={t("admin.simulation.pause")} icon={<Pause />} variant="warning" confirm testId="pause-sim" />
              )}
              <RunEngineButton action={runSimulationNowAction} />
            </div>
          </CardContent>
        </Card>
        {live && capacity ? (
          <Card>
            <CardHeader><CardTitle>{t("admin.earnings.capacityTitle")}</CardTitle><CardDescription>{t("admin.earnings.capacityHint")}</CardDescription></CardHeader>
            <CardContent className="grid gap-3">
              <dl className="grid grid-cols-3 gap-2 text-sm" data-testid="capacity">
                <div className="rounded-lg bg-surface-2 p-3"><dt className="text-xs text-muted">{t("admin.earnings.committed")}</dt><dd className="num font-semibold">{formatNumber(capacity.committedTh, locale, { min: 0, max: 4 })} TH/s</dd></div>
                <div className="rounded-lg bg-surface-2 p-3"><dt className="text-xs text-muted">{t("live.farmAvailable")}</dt><dd className="num font-semibold">{formatNumber(capacity.availableTh, locale, { min: 0, max: 4 })} TH/s</dd></div>
                <div className="rounded-lg bg-surface-2 p-3"><dt className="text-xs text-muted">{t("admin.earnings.avgPool")}</dt><dd className="num font-semibold">{capacity.avgPoolHashrate7d ? `${formatNumber(capacity.avgPoolHashrate7d, locale, { min: 0, max: 2 })} TH/s` : "—"}</dd></div>
              </dl>
              <div className="divide-y divide-border">
                <SettingRow action={updateSettingAction} settingKey="live.farmCapacityTh" label={t("admin.settings.keys.live.farmCapacityTh")} value={settings["live.farmCapacityTh"]} kind="decimal" />
                <SettingRow action={updateSettingAction} settingKey="live.maintenanceFeePercent" label={t("admin.settings.keys.live.maintenanceFeePercent")} value={settings["live.maintenanceFeePercent"]} kind="decimal" />
              </div>
              {!gatewayConfigured() && !bscDirectConfigured() && <Alert tone="warning">{t("deposit.gatewayMissing")}</Alert>}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader><CardTitle>{t("admin.simulation.multiplier")}</CardTitle><CardDescription>{t("admin.simulation.multiplierHint")}</CardDescription></CardHeader>
            <CardContent>
              <SettingRow action={updateSettingAction} settingKey="simulation.rewardMultiplier" label={t("admin.settings.keys.simulation.rewardMultiplier")} value={settings["simulation.rewardMultiplier"]} kind="decimal" />
            </CardContent>
          </Card>
        )}
      </div>

      {live && (
        <div className="mb-6 grid gap-6 xl:grid-cols-[1.3fr_1fr]">
          <Card>
            <CardHeader><CardTitle>{t("admin.earnings.recordTitle")}</CardTitle><CardDescription>{t("admin.earnings.recordHint")}</CardDescription></CardHeader>
            <CardContent><RecordEarningsForm action={recordEarningsAction} defaultDay={isoDate(lastClosedDay())} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Antpool</CardTitle><CardDescription>{t("admin.earnings.antpoolHint")}</CardDescription></CardHeader>
            <CardContent>
              {antpoolConfigured() ? <AntpoolTest action={antpoolTestAction} /> : <Alert tone="info">{t("admin.earnings.antpoolMissing")}</Alert>}
            </CardContent>
          </Card>
        </div>
      )}

      {live && (
        <Card className="mb-6">
          <CardHeader><CardTitle>{t("admin.earnings.historyTitle")}</CardTitle><CardDescription>{t("admin.earnings.historyHint")}</CardDescription></CardHeader>
          <CardContent>
            {earnings.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
              <Table data-testid="earnings-table">
                <THead><TR><TH>{t("admin.earnings.day")}</TH><TH className="text-end">BTC</TH><TH className="text-end">{t("admin.earnings.rateShort")}</TH><TH className="text-end">{t("admin.earnings.net")}</TH><TH className="text-end">{t("admin.earnings.poolHashrateShort")}</TH><TH className="text-end">{t("admin.earnings.entitled")}</TH><TH className="text-end">{t("admin.earnings.perTh")}</TH><TH className="text-end">{t("admin.earnings.distributed")}</TH><TH /></TR></THead>
                <TBody>
                  {earnings.map((e) => (
                    <TR key={e.id}>
                      <TD className="whitespace-nowrap text-xs">{formatDate(e.day, locale)}{e.note && <p className="max-w-40 truncate text-[11px] text-subtle" title={e.note}>{e.note}</p>}</TD>
                      <TD className="num text-end text-xs">{e.btcAmount.toString()}</TD>
                      <TD className="num text-end text-xs">{formatNumber(e.btcUsdtRate.toString(), locale)}</TD>
                      <TD className="num text-end text-xs">{formatUsdt(e.netUsdt.toString(), locale, 4)}<p className="text-[10px] text-subtle">−{e.feePercent.toString()}%</p></TD>
                      <TD className="num text-end text-xs">{formatNumber(e.poolHashrateTh.toString(), locale, { min: 0, max: 2 })}</TD>
                      <TD className="num text-end text-xs">{formatNumber(e.soldHashrateTh.toString(), locale, { min: 0, max: 2 })}</TD>
                      <TD className="num text-end text-xs">{formatNumber(e.perThUsdt.toString(), locale, { min: 6, max: 8 })}</TD>
                      <TD className="num text-end text-xs">{formatUsdt(e.distributed, locale, 4)}<p className="text-[10px] text-subtle">{e.rewardsCount}</p></TD>
                      <TD>{e.rewardsCount === 0 && <ActionButton action={deleteEarningsAction} fields={{ id: e.id }} label={t("common.delete")} icon={<Trash2 />} variant="danger" confirm />}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      <Card className="mb-6">
        <CardHeader><CardTitle>{t("admin.simulation.contracts")}</CardTitle></CardHeader>
        <CardContent>
          {contracts.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
            <Table data-testid="sim-contracts">
              <THead><TR><TH>{t("admin.review.user")}</TH><TH>{t("rewards.contract")}</TH><TH>{t("rewards.hashrate")}</TH><TH>{t("plans.duration")}</TH><TH>{t("dash.nextReward")}</TH><TH className="text-end">{t("dash.earned")}</TH><TH>{t("common.status")}</TH><TH /></TR></THead>
              <TBody>
                {contracts.map((c) => (
                  <TR key={c.id}>
                    <TD className="text-xs"><Link href={`/admin/users/${c.userId}`} className="hover:underline">{c.user.email}</Link></TD>
                    <TD>{c.planName}</TD>
                    <TD className="num">{formatNumber(c.hashrateTh.toString(), locale, { min: 0, max: 2 })} TH/s</TD>
                    <TD className="text-xs">{t("dash.progress", { done: c.daysCredited, total: c.durationDays })}</TD>
                    <TD className="text-xs">{formatDate(c.nextRewardDate, locale)}</TD>
                    <TD className="num text-end">{formatUsdt(c.totalRewarded.toString(), locale, 4)}</TD>
                    <TD><StatusBadge status={c.status} t={t} /></TD>
                    <TD>
                      {c.status === "ACTIVE"
                        ? <ActionButton action={contractAction} fields={{ op: "pause", contractId: c.id }} label={t("admin.simulation.pauseContract")} icon={<Pause />} confirm />
                        : <ActionButton action={contractAction} fields={{ op: "resume", contractId: c.id }} label={t("admin.simulation.resumeContract")} icon={<Play />} />}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t("admin.simulation.runs")}</CardTitle><CardDescription>{t("common.utcNote")}</CardDescription></CardHeader>
        <CardContent>
          {runs.length === 0 ? <EmptyState>{t("common.noData")}</EmptyState> : (
            <Table data-testid="sim-runs">
              <THead><TR><TH>{t("common.date")}</TH><TH>{t("admin.simulation.trigger")}</TH><TH>{t("admin.simulation.target")}</TH><TH className="text-end">{t("admin.simulation.created")}</TH><TH className="text-end">{t("admin.simulation.skipped")}</TH><TH className="text-end">{t("admin.simulation.total")}</TH><TH>{t("common.status")}</TH></TR></THead>
              <TBody>
                {runs.map((r) => (
                  <TR key={r.id}>
                    <TD className="whitespace-nowrap text-xs text-muted">{formatDateTime(r.startedAt, locale)}</TD>
                    <TD className="num text-xs">{r.trigger}</TD>
                    <TD className="text-xs">{formatDate(r.targetDate, locale)}</TD>
                    <TD className="num text-end">{r.rewardsCreated}</TD>
                    <TD className="num text-end">{r.rewardsSkipped}</TD>
                    <TD className="num text-end">{formatUsdt(r.totalAmount.toString(), locale, 4)}</TD>
                    <TD><StatusBadge status={r.status} t={t} />{r.error && <p className="mt-1 max-w-60 truncate text-[11px] text-danger" title={r.error}>{r.error}</p>}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
