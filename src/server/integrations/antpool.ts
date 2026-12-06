import { createHmac } from "node:crypto";

/**
 * Antpool read-only API — CONNECTION TEST ONLY.
 *
 * Antpool's official API guide (antpool.com/userApiGuide) is rendered client-side and could
 * not be read when this module was written. The request recipe below is the one shared by two
 * independent open-source clients (4tj/node-antpool, Elompenta/antpool-php-api):
 *   POST https://antpool.com/api/<endpoint>.htm with key, nonce, signature, coin
 *   signature = UPPERCASE hex HMAC-SHA256(secret, userId + key + nonce)
 * Response field names (daily earnings, hashrate) are NOT verified, so this module never feeds
 * balances: it only lets an administrator check the credentials and see the raw response.
 * Daily earnings are recorded by an administrator in Admin → Farm earnings.
 */

export type AntpoolConfig = { apiKey: string; apiSecret: string; userId: string; coin: string };

export function antpoolSignature(cfg: AntpoolConfig, nonce: string): string {
  return createHmac("sha256", cfg.apiSecret).update(`${cfg.userId}${cfg.apiKey}${nonce}`).digest("hex").toUpperCase();
}

export type AntpoolProbe = { endpoint: string; ok: boolean; httpStatus: number | null; body: unknown; error?: string };

export async function antpoolProbe(cfg: AntpoolConfig, endpoint: "account" | "hashrate", fetchImpl: typeof fetch = fetch): Promise<AntpoolProbe> {
  const nonce = String(Date.now());
  const form = new URLSearchParams({ key: cfg.apiKey, nonce, signature: antpoolSignature(cfg, nonce), coin: cfg.coin });
  try {
    const res = await fetchImpl(`https://antpool.com/api/${endpoint}.htm`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    let body: unknown = text.slice(0, 4000);
    try { body = JSON.parse(text); } catch { /* keep text */ }
    const b = body as { code?: unknown; message?: unknown } | null;
    const ok = res.ok && b !== null && typeof b === "object" && (b.code === 0 || b.message === "ok");
    return { endpoint, ok, httpStatus: res.status, body };
  } catch (e) {
    return { endpoint, ok: false, httpStatus: null, body: null, error: e instanceof Error ? e.message : String(e) };
  }
}
