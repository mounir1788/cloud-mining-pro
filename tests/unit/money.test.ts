import { describe, expect, it } from "vitest";
import { computeDailyReward, dec, parseAmountInput, sum, toDb, toStr } from "@/lib/money";

describe("money (decimal arithmetic)", () => {
  it("never uses floating point: 0.1 + 0.2 === 0.3", () => {
    expect(dec("0.1").add(dec("0.2")).eq(dec("0.3"))).toBe(true);
    expect(sum(["0.1", "0.2", "0.3"]).toFixed(8)).toBe("0.60000000");
  });

  it("parses valid user amounts with at most 2 decimals", () => {
    expect(parseAmountInput("100")?.toFixed(2)).toBe("100.00");
    expect(parseAmountInput("1,250.50")?.toFixed(2)).toBe("1250.50");
    expect(parseAmountInput(" 0.01 ")?.toFixed(2)).toBe("0.01");
  });

  it.each(["", "0", "-5", "1.234", "abc", "1e5", "00012", "1.", ".5", "9999999999999"])("rejects invalid amount %s", (v) => {
    expect(parseAmountInput(v)).toBeNull();
  });

  it("rejects non-string input", () => {
    expect(parseAmountInput(100 as unknown)).toBeNull();
    expect(parseAmountInput(null)).toBeNull();
  });

  it("computes daily rewards = hashrate × rate × multiplier, rounded DOWN to 8 dp", () => {
    expect(computeDailyReward("10", "0.055", "1").toFixed(8)).toBe("0.55000000");
    expect(computeDailyReward("50", "0.06", "1.5").toFixed(8)).toBe("4.50000000");
    // 3.3333 × 0.123456789 = 0.41151... must truncate, not round up
    expect(computeDailyReward("3.3333", "0.123456789", "1").toFixed(8)).toBe("0.41151851");
    expect(computeDailyReward("100", "0.065", "0").toFixed(8)).toBe("0.00000000");
  });

  it("accumulates 90 daily rewards exactly", () => {
    const daily = computeDailyReward("100", "0.065", "1");
    expect(sum(Array(90).fill(daily)).toFixed(8)).toBe("585.00000000");
  });

  it("serializes to 8 dp for the database (truncating)", () => {
    expect(toDb("1.123456789")).toBe("1.12345678");
    expect(toDb(5)).toBe("5.00000000");
    expect(toStr("1234.5678", 2)).toBe("1234.56");
  });
});
