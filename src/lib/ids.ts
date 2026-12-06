import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { compactDate } from "./dates";
import { isLiveMode } from "./mode";

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function randomCode(length: number): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += CROCKFORD[bytes[i] & 31];
  return out;
}

export type TxPrefix = "DEP" | "WDR" | "RWD" | "PLN" | "ADJ" | "CRD" | "WDC" | "REF";

/**
 * Internal platform reference, e.g. CMP-DEP-20261205-K7Q2M9XA (live) or SIM-DEP-… (simulation).
 * Deliberately NOT shaped like a blockchain transaction hash.
 */
export function generateTxId(prefix: TxPrefix, at: Date = new Date()): string {
  return `${isLiveMode() ? "CMP" : "SIM"}-${prefix}-${compactDate(at)}-${randomCode(8)}`;
}

/** 256-bit URL-safe random token (sessions, e-mail links). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
