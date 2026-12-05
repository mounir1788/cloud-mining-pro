import { describe, expect, it } from "vitest";
import { addDaysUTC, isoDate, lastClosedDay, parseIsoDate, utcDay, fractionOfUtcDay } from "@/lib/dates";
import { can } from "@/server/auth/rbac";
import { generateTxId } from "@/lib/ids";

describe("UTC dates", () => {
  it("uses UTC calendar days regardless of local timezone", () => {
    const d = new Date("2026-12-05T23:59:59.999Z");
    expect(isoDate(d)).toBe("2026-12-05");
    expect(utcDay(d).toISOString()).toBe("2026-12-05T00:00:00.000Z");
    expect(isoDate(lastClosedDay(d))).toBe("2026-12-04");
    expect(isoDate(addDaysUTC(parseIsoDate("2026-12-31"), 1))).toBe("2027-01-01");
    expect(fractionOfUtcDay(new Date("2026-12-05T12:00:00Z"))).toBeCloseTo(0.5);
  });
});

describe("transaction ids", () => {
  it("are internal SIM references, never blockchain-hash shaped", () => {
    const id = generateTxId("DEP", new Date("2026-12-05T10:00:00Z"));
    expect(id).toMatch(/^SIM-DEP-20261205-[0-9A-HJKMNP-TV-Z]{8}$/);
    expect(id).not.toMatch(/^(0x)?[0-9a-f]{64}$/i);
  });
});

describe("RBAC permission matrix", () => {
  it("USER cannot access admin features", () => {
    for (const p of ["admin:access", "admin:users", "admin:finance", "admin:simulation", "admin:settings", "support:manage"] as const) {
      expect(can("USER", p)).toBe(false);
    }
    expect(can("USER", "dashboard:access")).toBe(true);
  });
  it("SUPPORT only manages support", () => {
    expect(can("SUPPORT", "support:manage")).toBe(true);
    expect(can("SUPPORT", "admin:access")).toBe(true);
    expect(can("SUPPORT", "admin:finance")).toBe(false);
    expect(can("SUPPORT", "admin:users")).toBe(false);
    expect(can("SUPPORT", "admin:simulation")).toBe(false);
  });
  it("ADMIN has every permission; unknown roles have none", () => {
    expect(can("ADMIN", "admin:settings")).toBe(true);
    expect(can("ADMIN", "admin:finance")).toBe(true);
    expect(can("ROOT", "admin:access")).toBe(false);
    expect(can(undefined, "dashboard:access")).toBe(false);
  });
});
