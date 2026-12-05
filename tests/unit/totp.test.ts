import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, generateTotp, generateTotpSecret, hotp, otpauthUrl, verifyTotp, totpStep } from "@/server/auth/totp";
import { decryptSecret, encryptSecret } from "@/server/auth/crypto";

// RFC 6238 Appendix B (SHA-1) — secret "12345678901234567890"
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("TOTP (RFC 6238)", () => {
  it("encodes the RFC secret in base32", () => {
    expect(RFC_SECRET).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(base32Decode(RFC_SECRET).toString()).toBe("12345678901234567890");
  });

  it.each([
    [59, "287082"],
    [1111111109, "081804"],
    [1111111111, "050471"],
    [1234567890, "005924"],
    [2000000000, "279037"],
  ])("matches the RFC test vector at T=%i", (t, code) => {
    expect(generateTotp(RFC_SECRET, t * 1000)).toBe(code);
  });

  it("matches RFC 4226 HOTP vectors", () => {
    expect(hotp(RFC_SECRET, 0)).toBe("755224");
    expect(hotp(RFC_SECRET, 9)).toBe("520489");
  });

  it("verifies within ±1 step and returns the matched step", () => {
    const secret = generateTotpSecret();
    const now = Date.now();
    const prev = generateTotp(secret, now - 30_000);
    expect(verifyTotp(secret, generateTotp(secret, now), { atMs: now })).toBe(totpStep(now));
    expect(verifyTotp(secret, prev, { atMs: now })).toBe(totpStep(now) - 1);
    expect(verifyTotp(secret, generateTotp(secret, now - 120_000), { atMs: now })).toBeNull();
    expect(verifyTotp(secret, "12345", { atMs: now })).toBeNull();
    expect(verifyTotp(secret, "abcdef", { atMs: now })).toBeNull();
  });

  it("builds an otpauth URL", () => {
    const url = otpauthUrl("ABC", "a@b.c");
    expect(url.startsWith("otpauth://totp/")).toBe(true);
    expect(url).toContain("secret=ABC");
  });

  it("encrypts secrets at rest with AES-256-GCM (tamper-evident)", () => {
    const enc = encryptSecret("JBSWY3DPEHPK3PXP");
    expect(enc).not.toContain("JBSWY3DP");
    expect(decryptSecret(enc)).toBe("JBSWY3DPEHPK3PXP");
    const [iv, tag, data] = enc.split(".");
    const tampered = [iv, tag, data.slice(0, -2) + (data.endsWith("A") ? "BB" : "AA")].join(".");
    expect(() => decryptSecret(tampered)).toThrow();
  });
});
