import Decimal from "decimal.js";

/**
 * All simulated money math uses decimal.js — never JavaScript floats.
 * Amounts are persisted as NUMERIC(20,8) and exchanged with Prisma as strings.
 */
export const Money = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN });
export type Money = Decimal;

export const MONEY_DP = 8;
export const INPUT_DP = 2;

type DecimalLike = { toString(): string } | string | number;

export function dec(v: DecimalLike): Decimal {
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new Error("Invalid number");
    return new Money(v.toString());
  }
  return new Money(v.toString());
}

export const ZERO = new Money(0);

/** Truncate to 8 dp and serialize for the database. */
export function toDb(v: DecimalLike): string {
  return dec(v).toDecimalPlaces(MONEY_DP, Decimal.ROUND_DOWN).toFixed(MONEY_DP);
}

/** Serialize for the UI (string keeps full precision across the RSC boundary). */
export function toStr(v: DecimalLike, dp = MONEY_DP): string {
  return dec(v).toDecimalPlaces(dp, Decimal.ROUND_DOWN).toFixed(dp);
}

const AMOUNT_RE = /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/;

/** Parse a user-entered amount ("1250.50"). Returns null when invalid. */
export function parseAmountInput(raw: unknown): Decimal | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().replace(/,/g, "");
  if (!AMOUNT_RE.test(s)) return null;
  const d = new Money(s);
  return d.gt(0) ? d : null;
}

/**
 * Simulated daily reward = virtual hashrate (TH/s) × reward per TH/day × multiplier,
 * rounded DOWN to 8 decimals so the simulation never over-credits.
 */
export function computeDailyReward(hashrateTh: DecimalLike, ratePerTh: DecimalLike, multiplier: DecimalLike): Decimal {
  return dec(hashrateTh).mul(dec(ratePerTh)).mul(dec(multiplier)).toDecimalPlaces(MONEY_DP, Decimal.ROUND_DOWN);
}

export function sum(values: DecimalLike[]): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.add(dec(v)), new Money(0));
}
