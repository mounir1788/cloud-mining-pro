const DAY_MS = 86_400_000;

/** 00:00:00.000 UTC of the given instant's UTC calendar day. */
export function utcDay(d: Date = new Date()): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function addDaysUTC(d: Date, days: number): Date {
  return new Date(utcDay(d).getTime() + days * DAY_MS);
}

/** "YYYY-MM-DD" in UTC. */
export function isoDate(d: Date): string {
  return utcDay(d).toISOString().slice(0, 10);
}

export function parseIsoDate(s: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(`Invalid ISO date: ${s}`);
  return new Date(`${s}T00:00:00.000Z`);
}

/** The most recent UTC day that has fully closed (yesterday, UTC). */
export function lastClosedDay(now: Date = new Date()): Date {
  return addDaysUTC(utcDay(now), -1);
}

export function diffDaysUTC(a: Date, b: Date): number {
  return Math.round((utcDay(a).getTime() - utcDay(b).getTime()) / DAY_MS);
}

/** Fraction (0..1) of the current UTC day already elapsed. */
export function fractionOfUtcDay(now: Date = new Date()): number {
  return (now.getTime() - utcDay(now).getTime()) / DAY_MS;
}

export function compactDate(d: Date): string {
  return isoDate(d).replace(/-/g, "");
}

export { DAY_MS };
