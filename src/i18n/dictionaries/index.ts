import type { Locale } from "../config";
import { en, type Dictionary } from "./en";
import { ar } from "./ar";
import { fr } from "./fr";

import { LIVE_OVERRIDES } from "./live";
import { platformMode } from "@/lib/mode";

const DICTS: Record<Locale, Dictionary> = { en, ar, fr };

function deepMerge<T>(base: T, over: unknown): T {
  if (!over || typeof over !== "object" || Array.isArray(over)) return (over ?? base) as T;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(over as Record<string, unknown>)) {
    out[k] = v && typeof v === "object" && !Array.isArray(v) ? deepMerge(out[k], v) : v;
  }
  return out as T;
}

const liveCache = new Map<Locale, Dictionary>();

/** Live mode replaces every demo/simulation wording with the live texts (see ./live). */
export function getDictionary(locale: Locale): Dictionary {
  const base = DICTS[locale] ?? en;
  if (platformMode() !== "live") return base;
  let d = liveCache.get(locale);
  if (!d) {
    d = deepMerge(base, LIVE_OVERRIDES[locale] ?? LIVE_OVERRIDES.en);
    liveCache.set(locale, d);
  }
  return d;
}
export type { Dictionary };
