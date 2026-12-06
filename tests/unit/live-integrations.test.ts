import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { classifyStatus, createInvoice, signIpn, sortObjectDeep, verifyIpnSignature } from "@/server/integrations/nowpayments";
import { antpoolSignature } from "@/server/integrations/antpool";
import { computeDistribution } from "@/server/services/pool-earnings";

const SECRET = "test-ipn-secret-123";

describe("NOWPayments IPN signature", () => {
  it("signs the recursively key-sorted JSON with HMAC-SHA512 (official SDK format)", () => {
    const payload = { b: 1, a: { d: 2, c: [{ z: 1, y: 2 }] } };
    const canonical = '{"a":{"c":[{"y":2,"z":1}],"d":2},"b":1}';
    expect(JSON.stringify(sortObjectDeep(payload))).toBe(canonical);
    expect(signIpn(payload, SECRET)).toBe(createHmac("sha512", SECRET).update(canonical).digest("hex"));
  });

  it("verifies regardless of key order and rejects tampering", () => {
    const payload = { payment_id: 5077125051, payment_status: "finished", order_id: "dep1", price_amount: 150, price_currency: "usd" };
    const sig = signIpn(payload, SECRET);
    expect(verifyIpnSignature({ price_currency: "usd", order_id: "dep1", price_amount: 150, payment_status: "finished", payment_id: 5077125051 }, sig, SECRET)).toBe(true);
    expect(verifyIpnSignature(payload, sig.toUpperCase(), SECRET)).toBe(true);
    expect(verifyIpnSignature({ ...payload, price_amount: 1500 }, sig, SECRET)).toBe(false);
    expect(verifyIpnSignature(payload, sig, "another-secret")).toBe(false);
    expect(verifyIpnSignature(payload, null, SECRET)).toBe(false);
    expect(verifyIpnSignature(payload, "", SECRET)).toBe(false);
    expect(verifyIpnSignature(payload, "zz-not-hex", SECRET)).toBe(false);
    expect(verifyIpnSignature(payload, sig.slice(0, 64), SECRET)).toBe(false);
  });

  it("only 'finished' credits a deposit", () => {
    expect(classifyStatus("finished")).toBe("paid");
    for (const s of ["confirmed", "confirming", "waiting", "sending", undefined]) expect(classifyStatus(s)).toBe("progress");
    for (const s of ["failed", "expired", "refunded", "cancelled"]) expect(classifyStatus(s)).toBe("failed");
    expect(classifyStatus("partially_paid")).toBe("review");
  });
});

describe("NOWPayments invoice", () => {
  const cfg = { apiKey: "api-key-123", ipnSecret: SECRET, apiUrl: "https://api.nowpayments.io/v1", priceCurrency: "usd" };
  const req = { amount: "150.5", orderId: "dep_1", description: "Deposit X", callbackUrl: "https://site/api/payments/nowpayments", successUrl: "https://site/ok", cancelUrl: "https://site/no" };

  it("POSTs /invoice with the API key header and returns the hosted invoice URL", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "4522625843", invoice_url: "https://nowpayments.io/payment/?iid=4522625843" }), { status: 200 }));
    const inv = await createInvoice(cfg, req, fetchMock as unknown as typeof fetch);
    expect(inv).toEqual({ id: "4522625843", url: "https://nowpayments.io/payment/?iid=4522625843" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.nowpayments.io/v1/invoice");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("api-key-123");
    expect(JSON.parse(init.body as string)).toEqual({
      price_amount: 150.5, price_currency: "usd", order_id: "dep_1", order_description: "Deposit X",
      ipn_callback_url: "https://site/api/payments/nowpayments", success_url: "https://site/ok", cancel_url: "https://site/no",
    });
  });

  it("reports gateway errors instead of pretending the invoice exists", async () => {
    const bad = vi.fn(async () => new Response('{"message":"Invalid api key"}', { status: 403 }));
    await expect(createInvoice(cfg, req, bad as unknown as typeof fetch)).rejects.toMatchObject({ code: "GATEWAY_UNAVAILABLE" });
    const down = vi.fn(async () => { throw new Error("ECONNREFUSED"); });
    await expect(createInvoice(cfg, req, down as unknown as typeof fetch)).rejects.toMatchObject({ code: "GATEWAY_UNAVAILABLE" });
  });
});

describe("Antpool request signature", () => {
  it("is the upper-case hex HMAC-SHA256 of userId + key + nonce", () => {
    const cfg = { apiKey: "k1", apiSecret: "s1", userId: "farm01", coin: "BTC" };
    expect(antpoolSignature(cfg, "1700000000000")).toBe(createHmac("sha256", "s1").update("farm01k11700000000000").digest("hex").toUpperCase());
  });
});

describe("reward distribution from actual earnings", () => {
  it("matches the documented example", () => {
    const r = computeDistribution({ btcAmount: "0.00075", btcUsdtRate: "90000", feePercent: "10", poolHashrateTh: "1500", soldHashrateTh: "800" });
    expect(r.gross.toFixed(2)).toBe("67.50");
    expect(r.net.toFixed(2)).toBe("60.75");
    expect(r.perTh.toFixed(4)).toBe("0.0405");
    expect(r.perTh.mul(30).toFixed(3)).toBe("1.215");
  });

  it("never distributes more than the net earnings, even when more hashrate is entitled than the pool reported", () => {
    const r = computeDistribution({ btcAmount: "0.00123457", btcUsdtRate: "97123.45", feePercent: "7.5", poolHashrateTh: "400", soldHashrateTh: "650.5" });
    expect(r.perTh.mul("650.5").lte(r.net)).toBe(true);
    const zero = computeDistribution({ btcAmount: "0.01", btcUsdtRate: "90000", feePercent: "0", poolHashrateTh: "0", soldHashrateTh: "0" });
    expect(zero.perTh.toString()).toBe("0");
  });
});
