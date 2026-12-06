"use client";

import { useState, type ReactNode } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { BarChart3, Table2 } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";

/** Palette validated for the dark chart surface (#0d1526) — see docs/ARCHITECTURE.md. */
export const SERIES = { s1: "#338ced", s2: "#e76624", s3: "#00a888", s4: "#d28e05", single: "#10b981" } as const;
const GRID = "#1e2a44";
const AXIS = "#6b7a99";

export type SeriesDef = { key: string; label: string; color: string; dp?: number };
type Row = Record<string, string | number>;

function compact(v: number, locale: string) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-u-nu-latn" : locale, { notation: "compact", maximumFractionDigits: 2 }).format(v);
}

function TooltipBox({ active, payload, label, series }: { active?: boolean; payload?: { dataKey?: unknown; value?: unknown }[]; label?: unknown; series: SeriesDef[] }) {
  const { shortDay, num } = useI18n();
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-40 rounded-xl border border-border-strong bg-surface-2/95 px-3 py-2 text-xs shadow-2xl backdrop-blur">
      <p className="mb-1.5 font-semibold text-fg">{shortDay(String(label))} · UTC</p>
      {series.map((s) => {
        const p = payload.find((x) => x.dataKey === s.key);
        if (!p) return null;
        return (
          <p key={s.key} className="flex items-center justify-between gap-4 py-0.5 text-muted">
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />{s.label}</span>
            <span className="num font-semibold text-fg">{num(Number(p.value ?? 0), s.dp ?? 2)}</span>
          </p>
        );
      })}
    </div>
  );
}

/** Card with a chart/table toggle so every figure is also available as text. */
export function ChartCard({ title, subtitle, children, table, testId }: { title: string; subtitle?: string; children: ReactNode; table: ReactNode; testId?: string }) {
  const { t } = useI18n();
  const [view, setView] = useState<"chart" | "table">("chart");
  return (
    <section className="rounded-2xl border border-border bg-surface p-5" data-testid={testId}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-fg">{title}</h3>
          {subtitle && <p className="text-xs text-subtle">{subtitle}</p>}
        </div>
        <div className="flex rounded-lg border border-border p-0.5" role="group">
          {(["chart", "table"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={cn("inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs", view === v ? "bg-surface-3 text-fg" : "text-muted hover:text-fg")}
            >
              {v === "chart" ? <BarChart3 className="size-3.5" aria-hidden /> : <Table2 className="size-3.5" aria-hidden />}
              {v === "chart" ? t("dash.charts.chartView") : t("dash.charts.tableView")}
            </button>
          ))}
        </div>
      </div>
      {view === "chart" ? <div className="h-64" dir="ltr">{children}</div> : <div className="max-h-64 overflow-y-auto">{table}</div>}
    </section>
  );
}

function DataTable({ rows, series }: { rows: Row[]; series: SeriesDef[] }) {
  const { t, shortDay, num } = useI18n();
  return (
    <table className="w-full text-xs">
      <thead className="sticky top-0 bg-surface text-subtle">
        <tr>
          <th className="px-2 py-2 text-start font-semibold">{t("common.date")}</th>
          {series.map((s) => <th key={s.key} className="px-2 py-2 text-end font-semibold">{s.label}</th>)}
        </tr>
      </thead>
      <tbody className="divide-y divide-border/60">
        {[...rows].reverse().map((r) => (
          <tr key={String(r.day)}>
            <td className="px-2 py-1.5 text-muted">{shortDay(String(r.day))}</td>
            {series.map((s) => <td key={s.key} className="num px-2 py-1.5 text-end text-fg">{num(Number(r[s.key] ?? 0), s.dp ?? 2)}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function useAxes() {
  const { shortDay, locale } = useI18n();
  const x = (
    <XAxis dataKey="day" tickFormatter={(d: string) => shortDay(d)} tick={{ fill: AXIS, fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={28} />
  );
  const y = (
    <YAxis tickFormatter={(v: number) => compact(v, locale)} tick={{ fill: AXIS, fontSize: 11 }} tickLine={false} axisLine={false} width={44} />
  );
  return { x, y };
}

function isEmpty(rows: Row[], series: SeriesDef[]) {
  return rows.every((r) => series.every((s) => Number(r[s.key] ?? 0) === 0));
}

function Empty() {
  const { t } = useI18n();
  return <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted">{t("dash.charts.empty")}</div>;
}

/** Single-series area (e.g. balance history) with crosshair tooltip. */
export function AreaSeriesChart({ title, subtitle, rows, series, testId }: { title: string; subtitle?: string; rows: Row[]; series: SeriesDef; testId?: string }) {
  const { x, y } = useAxes();
  const id = `grad-${series.key}`;
  return (
    <ChartCard title={title} subtitle={subtitle} testId={testId} table={<DataTable rows={rows} series={[series]} />}>
      {isEmpty(rows, [series]) ? <Empty /> : (
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={rows.map((r) => ({ ...r, [series.key]: Number(r[series.key]) }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={series.color} stopOpacity={0.28} />
                <stop offset="100%" stopColor={series.color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke={GRID} />
            {x}{y}
            <Tooltip cursor={{ stroke: "#2b3b60", strokeWidth: 1 }} content={<TooltipBox series={[series]} />} />
            <Area type="monotone" dataKey={series.key} stroke={series.color} strokeWidth={2} fill={`url(#${id})`} activeDot={{ r: 4, stroke: "#0d1526", strokeWidth: 2 }} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}

/** Single-series step line (e.g. rewarded hashrate per day). */
export function LineSeriesChart({ title, subtitle, rows, series, testId }: { title: string; subtitle?: string; rows: Row[]; series: SeriesDef; testId?: string }) {
  const { x, y } = useAxes();
  return (
    <ChartCard title={title} subtitle={subtitle} testId={testId} table={<DataTable rows={rows} series={[series]} />}>
      {isEmpty(rows, [series]) ? <Empty /> : (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows.map((r) => ({ ...r, [series.key]: Number(r[series.key]) }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={GRID} />
            {x}{y}
            <Tooltip cursor={{ stroke: "#2b3b60", strokeWidth: 1 }} content={<TooltipBox series={[series]} />} />
            <Line type="stepAfter" dataKey={series.key} stroke={series.color} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: "#0d1526", strokeWidth: 2 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}

/** Bars: one series (no legend) or grouped series (legend always shown). */
export function BarSeriesChart({ title, subtitle, rows, series, testId }: { title: string; subtitle?: string; rows: Row[]; series: SeriesDef[]; testId?: string }) {
  const { x, y } = useAxes();
  const data = rows.map((r) => {
    const out: Row = { day: r.day };
    for (const s of series) out[s.key] = Number(r[s.key] ?? 0);
    return out;
  });
  return (
    <ChartCard title={title} subtitle={subtitle} testId={testId} table={<DataTable rows={rows} series={series} />}>
      {isEmpty(rows, series) ? <Empty /> : (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2} barCategoryGap="20%">
            <CartesianGrid vertical={false} stroke={GRID} />
            {x}{y}
            <Tooltip cursor={{ fill: "rgb(43 59 96 / 0.35)" }} content={<TooltipBox series={series} />} />
            {series.length > 1 && (
              <Legend verticalAlign="top" align="right" height={28} iconType="square" iconSize={10} itemSorter={null}
                formatter={(value: string) => <span style={{ color: "#93a1bf", fontSize: 12 }}>{series.find((s) => s.key === value)?.label ?? value}</span>} />
            )}
            {series.map((s) => (
              <Bar key={s.key} dataKey={s.key} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}
