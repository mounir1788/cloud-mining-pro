import Decimal from "decimal.js";
import { dec } from "@/lib/money";

/**
 * Live mode — withdrawals paid in Algerian dinars by BaridiMob (Algérie Poste).
 *
 * No public API of Algérie Poste / BaridiMob is used (none could be verified): the customer enters his
 * RIP and name, the DZD amount is fixed at request time at the configured rate, and an operator sends the
 * dinars with his own BaridiMob app, then records the transfer reference. Deposits stay in USDT only.
 */

export const FIAT = "DZD";
/** Algérie Poste RIP as shown in BaridiMob: 20 digits (only the format is checked). */
export const RIP_RE = /^\d{20}$/;

/** USD → DZD, rounded DOWN to the centime. */
export function usdToDzd(usd: Decimal.Value, rate: Decimal.Value): Decimal {
  return dec(usd).mul(dec(rate)).toDecimalPlaces(2, Decimal.ROUND_DOWN);
}
