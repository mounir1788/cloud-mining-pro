import type { Locale } from "../../config";
import { enLive } from "./en";
import { arLive } from "./ar";
import { frLive } from "./fr";

export const LIVE_OVERRIDES: Record<Locale, unknown> = { en: enLive, ar: arLive, fr: frLive };
