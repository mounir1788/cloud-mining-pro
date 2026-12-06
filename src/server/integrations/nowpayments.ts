import { createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "@/lib/errors";

/**
 * NOWPayments — licensed crypto payment gateway (live mode deposits).
 *
 * Verified against the official sources of the NowPaymentsIO GitHub organisation:
 *  - base URL https://api.nowpayments.io/v1, API key in the `x-api-key` header,
 *    POST /invoice {price_amount, price_currency, order_id, order_description,
 *    ipn_callback_url, success_url, cancel_url} → {id, invoice_url, ...}
 *    (nowpayments-api-js: src/utils/connect-api.ts, src/actions/create-invoice)
 *  - IPN: header `x-nowpayments-sig` = hex HMAC-SHA512, keyed with the IPN secret, of
 *    JSON.stringify(payload with object keys sorted recursively)
 *    (nowpayments-sdk-nodejs: src/ipn.js)
 *  - payment_status "finished" is the only status mapped to "paid" by the official SDK.
 * The platform never sees card data, wallet keys or blockchain data: the customer pays on the
 * gateway's page and the gateway notifies us.
 */

/** payCurrency: coin locked on the invoice (e.g. "usdtbsc" = USDT BEP20); "any"/undefined = customer chooses. */
export type NowPaymentsConfig = { apiKey: string; ipnSecret: string; apiUrl: string; priceCurrency: string; payCurrency?: string };

export type InvoiceRequest = {
  amount: string;
  orderId: string;
  description: string;
  callbackUrl: string;
  successUrl: string;
  cancelUrl: string;
};

export type Invoice = { id: string; url: string };

type FetchLike = typeof fetch;

export async function createInvoice(cfg: NowPaymentsConfig, req: InvoiceRequest, fetchImpl: FetchLike = fetch): Promise<Invoice> {
  let res: Response;
  try {
    res = await fetchImpl(`${cfg.apiUrl.replace(/\/$/, "")}/invoice`, {
      method: "POST",
      headers: { "x-api-key": cfg.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        price_amount: Number(req.amount),
        price_currency: cfg.priceCurrency,
        order_id: req.orderId,
        order_description: req.description,
        ipn_callback_url: req.callbackUrl,
        success_url: req.successUrl,
        cancel_url: req.cancelUrl,
        // Optional per the official SDK (nowpayments-api-js createInvoice): locks the coin.
        ...(cfg.payCurrency && cfg.payCurrency !== "any" ? { pay_currency: cfg.payCurrency } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    throw new AppError("GATEWAY_UNAVAILABLE", `NOWPayments unreachable: ${e instanceof Error ? e.message : String(e)}`);
  }
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  if (!res.ok || body.id === undefined || typeof body.invoice_url !== "string") {
    throw new AppError("GATEWAY_UNAVAILABLE", `NOWPayments invoice failed (HTTP ${res.status}): ${text.slice(0, 300)}`);
  }
  const url = body.invoice_url;
  if (!/^https:\/\//.test(url)) throw new AppError("GATEWAY_UNAVAILABLE", "NOWPayments returned a non-HTTPS invoice URL");
  return { id: String(body.id), url };
}

/** Recursively sorts object keys, exactly like the official SDK's sortObjectDeep. */
export function sortObjectDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortObjectDeep);
  if (value !== null && typeof value === "object") {
    return Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((acc, k) => {
        acc[k] = sortObjectDeep((value as Record<string, unknown>)[k]);
        return acc;
      }, {});
  }
  return value;
}

export function signIpn(payload: unknown, ipnSecret: string): string {
  return createHmac("sha512", ipnSecret.trim()).update(JSON.stringify(sortObjectDeep(payload))).digest("hex");
}

export function verifyIpnSignature(payload: unknown, signature: string | null, ipnSecret: string): boolean {
  if (!signature || !/^[0-9a-f]+$/i.test(signature)) return false;
  const expected = Buffer.from(signIpn(payload, ipnSecret), "hex");
  const given = Buffer.from(signature.toLowerCase(), "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export type IpnPayload = {
  payment_id?: number | string;
  invoice_id?: number | string | null;
  payment_status?: string;
  order_id?: string;
  price_amount?: number | string;
  price_currency?: string;
  pay_currency?: string;
  actually_paid?: number | string;
};

/** Raw gateway statuses → what the platform does with the deposit. */
export function classifyStatus(status: string | undefined): "paid" | "failed" | "review" | "progress" {
  switch (status) {
    case "finished":
      return "paid";
    case "failed":
    case "expired":
    case "refunded":
    case "cancelled":
    case "canceled":
      return "failed";
    case "partially_paid":
      return "review"; // customer sent less than invoiced: an operator decides
    default:
      return "progress"; // waiting, confirming, confirmed, sending
  }
}
