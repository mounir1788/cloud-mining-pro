"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Locale } from "./config";
import type { Dictionary } from "./dictionaries/en";
import { interpolate, lookup, formatUsdt, formatDate, formatDateTime, formatNumber, formatShortDay } from "./format";

type Ctx = { locale: Locale; dict: Dictionary; live: boolean };
const I18nContext = createContext<Ctx | null>(null);

export function I18nProvider({ locale, dict, live, children }: Ctx & { children: ReactNode }) {
  const value = useMemo(() => ({ locale, dict, live }), [locale, dict, live]);
  return <I18nContext value={value}>{children}</I18nContext>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  const { locale, dict, live } = ctx;
  return {
    locale,
    live,
    dir: locale === "ar" ? ("rtl" as const) : ("ltr" as const),
    t: (key: string, params?: Record<string, string | number>) => interpolate(lookup(dict, key) ?? key, params),
    usdt: (v: string | number, dp = 2) => formatUsdt(v, locale, dp),
    num: (v: string | number, dp = 2) => formatNumber(v, locale, { min: dp, max: dp }),
    date: (v: Date | string) => formatDate(v, locale),
    dateTime: (v: Date | string) => formatDateTime(v, locale),
    shortDay: (v: string) => formatShortDay(v, locale),
  };
}
