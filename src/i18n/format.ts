import type { Locale } from "./config";

// Latin digits everywhere (including Arabic) for unambiguous financial figures.
const NUM_LOCALE: Record<Locale, string> = { en: "en-US", ar: "ar-u-nu-latn", fr: "fr-FR" };

export function formatNumber(value: string | number, locale: Locale, opts: { min?: number; max?: number } = {}) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return "—";
  return new Intl.NumberFormat(NUM_LOCALE[locale], {
    minimumFractionDigits: opts.min ?? 2,
    maximumFractionDigits: opts.max ?? opts.min ?? 2,
  }).format(n);
}

/** "1,234.56 USDT" — display only; arithmetic is done server-side with decimals. */
export function formatUsdt(value: string | number, locale: Locale, dp = 2) {
  return `${formatNumber(value, locale, { min: dp, max: dp })} USDT`;
}

export function formatDate(value: Date | string, locale: Locale) {
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat(NUM_LOCALE[locale], { year: "numeric", month: "short", day: "2-digit", timeZone: "UTC" }).format(d);
}

export function formatDateTime(value: Date | string, locale: Locale) {
  const d = typeof value === "string" ? new Date(value) : value;
  return `${new Intl.DateTimeFormat(NUM_LOCALE[locale], {
    year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC",
  }).format(d)} UTC`;
}

export function formatShortDay(isoDay: string, locale: Locale) {
  return new Intl.DateTimeFormat(NUM_LOCALE[locale], { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${isoDay}T00:00:00Z`));
}

export function interpolate(template: string, params?: Record<string, string | number>) {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, k: string) => (params[k] !== undefined ? String(params[k]) : `{${k}}`));
}

export function lookup(dict: unknown, key: string): string | undefined {
  const r = walk(dict, key.split("."));
  return typeof r === "string" ? r : undefined;
}

/** Resolves nested keys; also supports dictionary keys that themselves contain dots (e.g. setting names). */
function walk(cur: unknown, parts: string[]): unknown {
  if (parts.length === 0) return cur;
  if (!cur || typeof cur !== "object") return undefined;
  const obj = cur as Record<string, unknown>;
  for (let i = parts.length; i >= 1; i--) {
    const k = parts.slice(0, i).join(".");
    if (k in obj) {
      const r = walk(obj[k], parts.slice(i));
      if (r !== undefined) return r;
    }
  }
  return undefined;
}

/** Amount actually received (up to 8 decimals); "—" while it is not known yet. */
export function formatReceived(value: string | number, locale: Locale) {
  if (Number(value) === 0) return "—";
  return `${formatNumber(value, locale, { min: 2, max: 8 })} USDT`;
}
