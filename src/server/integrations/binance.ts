import { createHmac } from "node:crypto";
import { AppError } from "@/lib/errors";

/**
 * Binance — READ-ONLY access to the operator's own deposit history.
 *
 * Endpoint (official docs, Wallet › Capital › Deposit History):
 *   GET /sapi/v1/capital/deposit/hisrec  (USER_DATA, signed)
 *   params: coin, status, startTime, endTime (< 90 days apart), offset, limit (max 1000), txId, recvWindow, timestamp
 *   status: 0 pending · 1 success · 2 rejected · 6 credited but cannot withdraw · 7 wrong deposit · 8 waiting user confirm
 * Signing (official docs, "SIGNED endpoints"): HMAC-SHA256 of the query string with the API secret, hex,
 * sent as `signature`; the API key goes in the `X-MBX-APIKEY` header.
 *
 * The platform only READS deposits that already arrived in the operator's account. It never withdraws,
 * trades or transfers: the API key must have reading permission only.
 */

export type BinanceConfig = { apiUrl: string; apiKey: string; apiSecret: string; network: string };

export type BinanceDeposit = {
  id: string;
  amount: string;
  coin: string;
  network: string;
  status: number;
  address: string;
  txId: string;
  insertTime: number;
  travelRuleStatus: number;
};

export const BINANCE_STATUS = { PENDING: 0, SUCCESS: 1, REJECTED: 2, CREDITED_LOCKED: 6, WRONG: 7, WAITING_USER: 8 } as const;
const PAGE = 1000;
const MAX_PAGES = 10;

type FetchLike = typeof fetch;

/** HMAC-SHA256(query, secret) as lower-case hex — Binance "SIGNED" endpoints. */
export function signQuery(query: string, secret: string): string {
  return createHmac("sha256", secret).update(query).digest("hex");
}

async function signedGet<T>(cfg: BinanceConfig, path: string, params: Record<string, string | number>, fetchImpl: FetchLike, now: number): Promise<T> {
  const query = new URLSearchParams({
    ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])),
    recvWindow: "10000",
    timestamp: String(now),
  }).toString();
  let res: Response;
  try {
    res = await fetchImpl(`${cfg.apiUrl}${path}?${query}&signature=${signQuery(query, cfg.apiSecret)}`, {
      method: "GET",
      headers: { "X-MBX-APIKEY": cfg.apiKey },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    throw new AppError("EXCHANGE_UNAVAILABLE", `Binance unreachable: ${e instanceof Error ? e.message : String(e)}`);
  }
  let body: unknown;
  try { body = await res.json(); } catch { throw new AppError("EXCHANGE_UNAVAILABLE", `Binance returned non-JSON (HTTP ${res.status})`); }
  if (!res.ok) {
    const b = (body ?? {}) as { code?: number; msg?: string };
    // 451 = the server is in a location Binance does not serve; -2015 = invalid key, IP or permissions; -1021 = clock drift.
    throw new AppError("EXCHANGE_UNAVAILABLE", `Binance ${path} failed (HTTP ${res.status}, code ${b.code ?? "?"}): ${b.msg ?? "no message"}`);
  }
  return body as T;
}

function parseDeposit(raw: unknown): BinanceDeposit | null {
  const r = raw as Record<string, unknown>;
  if (!r || typeof r !== "object") return null;
  const id = r.id === undefined || r.id === null ? "" : String(r.id);
  const amount = typeof r.amount === "string" ? r.amount : typeof r.amount === "number" ? String(r.amount) : "";
  if (!/^[0-9A-Za-z_-]{1,64}$/.test(id) || !/^\d+(\.\d+)?$/.test(amount) || typeof r.status !== "number" || typeof r.insertTime !== "number") return null;
  return {
    id,
    amount,
    coin: String(r.coin ?? ""),
    network: String(r.network ?? ""),
    status: r.status,
    address: String(r.address ?? ""),
    txId: String(r.txId ?? ""),
    insertTime: r.insertTime,
    travelRuleStatus: typeof r.travelRuleStatus === "number" ? r.travelRuleStatus : 0,
  };
}

/** USDT deposits received on the operator's Binance account between startTime and endTime (ms), all statuses. */
export async function fetchUsdtDeposits(cfg: BinanceConfig, range: { startTime: number; endTime: number }, fetchImpl: FetchLike = fetch, now: number = Date.now()): Promise<BinanceDeposit[]> {
  if (range.endTime - range.startTime >= 89 * 24 * 3600_000) throw new AppError("EXCHANGE_UNAVAILABLE", "Binance deposit history window must be shorter than 90 days");
  const out: BinanceDeposit[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const rows = await signedGet<unknown>(cfg, "/sapi/v1/capital/deposit/hisrec", {
      coin: "USDT", startTime: range.startTime, endTime: range.endTime, offset: page * PAGE, limit: PAGE,
    }, fetchImpl, now);
    if (!Array.isArray(rows)) throw new AppError("EXCHANGE_UNAVAILABLE", "Binance deposit history: unexpected response");
    for (const r of rows) { const d = parseDeposit(r); if (d) out.push(d); }
    if (rows.length < PAGE) break;
  }
  return out;
}

/**
 * Withdraw History (official docs, Wallet › Capital): GET /sapi/v1/capital/withdraw/history (USER_DATA, signed)
 * params: coin, withdrawOrderId, status, offset, limit (max 1000), idList, startTime, endTime (< 90 days apart)
 * status filter values documented: 0 Email Sent · 2 Awaiting Approval · 3 Rejected · 4 Processing · 6 Completed
 * fields: id, amount, transactionFee, coin, status, address, txId, network, transferType (1 internal, 0 external)
 */
export type BinanceWithdrawal = { id: string; amount: string; transactionFee: string; coin: string; status: number; address: string; txId: string; network: string; transferType: number };
export const BINANCE_WITHDRAW_COMPLETED = 6;

function parseWithdrawal(raw: unknown): BinanceWithdrawal | null {
  const r = raw as Record<string, unknown>;
  if (!r || typeof r !== "object") return null;
  const id = r.id === undefined || r.id === null ? "" : String(r.id);
  const num = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "0");
  const amount = num(r.amount);
  const fee = num(r.transactionFee);
  if (!/^[0-9A-Za-z_-]{1,64}$/.test(id) || !/^\d+(\.\d+)?$/.test(amount) || !/^\d+(\.\d+)?$/.test(fee) || typeof r.status !== "number") return null;
  return {
    id, amount, transactionFee: fee, coin: String(r.coin ?? ""), status: r.status, address: String(r.address ?? ""),
    txId: String(r.txId ?? ""), network: String(r.network ?? ""), transferType: typeof r.transferType === "number" ? r.transferType : 0,
  };
}

/** USDT withdrawals made from the operator's Binance account between startTime and endTime (ms). */
export async function fetchUsdtWithdrawals(cfg: BinanceConfig, range: { startTime: number; endTime: number }, fetchImpl: FetchLike = fetch, now: number = Date.now()): Promise<BinanceWithdrawal[]> {
  if (range.endTime - range.startTime >= 89 * 24 * 3600_000) throw new AppError("EXCHANGE_UNAVAILABLE", "Binance withdraw history window must be shorter than 90 days");
  const out: BinanceWithdrawal[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const rows = await signedGet<unknown>(cfg, "/sapi/v1/capital/withdraw/history", {
      coin: "USDT", startTime: range.startTime, endTime: range.endTime, offset: page * PAGE, limit: PAGE,
    }, fetchImpl, now);
    if (!Array.isArray(rows)) throw new AppError("EXCHANGE_UNAVAILABLE", "Binance withdraw history: unexpected response");
    for (const r of rows) { const w = parseWithdrawal(r); if (w) out.push(w); }
    if (rows.length < PAGE) break;
  }
  return out;
}
