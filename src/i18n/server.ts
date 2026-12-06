import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { DEFAULT_LOCALE, LOCALE_COOKIE, dirOf, isLocale, negotiateLocale, type Locale } from "./config";
import { getDictionary } from "./dictionaries";
import { interpolate, lookup } from "./format";
import { en } from "./dictionaries/en";
import { platformMode } from "@/lib/mode";

export const getLocale = cache(async (): Promise<Locale> => {
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(c)) return c;
  return negotiateLocale((await headers()).get("accept-language")) ?? DEFAULT_LOCALE;
});

export type TFunction = (key: string, params?: Record<string, string | number>) => string;

export function makeT(locale: Locale): TFunction {
  const dict = getDictionary(locale);
  const fallback = getDictionary("en");
  return (key, params) => interpolate(lookup(dict, key) ?? lookup(fallback, key) ?? lookup(en, key) ?? key, params);
}

export const getI18n = cache(async () => {
  const locale = await getLocale();
  const mode = platformMode();
  return { locale, dir: dirOf(locale), dict: getDictionary(locale), t: makeT(locale), mode, live: mode === "live" };
});
