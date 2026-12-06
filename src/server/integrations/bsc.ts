import { AppError } from "@/lib/errors";

/**
 * BNB Smart Chain (BEP20) — read-only verification of USDT transfers to the operator's own address.
 *
 * Only standard Ethereum JSON-RPC methods are used (eth_getTransactionReceipt, eth_getBlockByNumber),
 * against any BSC RPC endpoint the operator configures. The platform never holds keys, never signs
 * and never sends anything on-chain: it only READS a transaction the customer says he sent.
 *
 * Verified on mainnet (eth_call on the default contract): decimals() = 18, symbol() = "USDT".
 * A transfer counts only when it is in a FINALIZED block (`finalized` block tag, BSC fast finality).
 */

export type BscConfig = { rpcUrl: string; depositAddress: string; usdtContract: string };

/** keccak256("Transfer(address,address,uint256)") — the standard ERC-20/BEP-20 Transfer event. */
export const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
export const USDT_BEP20_DECIMALS = 18;
export const TX_HASH_RE = /^0x[0-9a-f]{64}$/;

type FetchLike = typeof fetch;

export type TransferInspection =
  | { state: "not_found" }
  | { state: "failed" }
  | { state: "no_transfer" }
  | { state: "found"; value: bigint; blockNumber: bigint; finalized: boolean; timestamp: Date; from: string };

/** "50.0137" → 50013700000000000000n (decimals = 18). Throws on malformed input. */
export function toBaseUnits(amount: string, decimals = USDT_BEP20_DECIMALS): bigint {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(amount.trim());
  if (!m) throw new Error(`invalid amount ${amount}`);
  const frac = (m[2] ?? "").replace(/0+$/, "");
  if (frac.length > decimals) throw new Error(`too many decimals in ${amount}`);
  return BigInt(m[1]) * BigInt(10) ** BigInt(decimals) + BigInt(frac.padEnd(decimals, "0") || "0");
}

/** 50013700000000000000n → "50.0137" */
export function fromBaseUnits(value: bigint, decimals = USDT_BEP20_DECIMALS): string {
  const base = BigInt(10) ** BigInt(decimals);
  const frac = (value % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return frac ? `${value / base}.${frac}` : `${value / base}`;
}

/** 0xAbC… (20 bytes) → 32-byte topic, lower-case. */
export function addressTopic(address: string): string {
  return `0x${address.toLowerCase().replace(/^0x/, "").padStart(64, "0")}`;
}

function topicAddress(topic: string): string {
  return `0x${topic.slice(-40)}`.toLowerCase();
}

async function rpc<T>(cfg: BscConfig, method: string, params: unknown[], fetchImpl: FetchLike): Promise<T> {
  let res: Response;
  try {
    res = await fetchImpl(cfg.rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    throw new AppError("CHAIN_UNAVAILABLE", `BSC RPC unreachable: ${e instanceof Error ? e.message : String(e)}`);
  }
  let body: { result?: T; error?: { message?: string } };
  try { body = await res.json(); } catch { throw new AppError("CHAIN_UNAVAILABLE", `BSC RPC returned non-JSON (HTTP ${res.status})`); }
  if (!res.ok || body.error || !("result" in body)) {
    throw new AppError("CHAIN_UNAVAILABLE", `BSC RPC ${method} failed (HTTP ${res.status}): ${body.error?.message ?? "no result"}`);
  }
  return body.result as T;
}

type Receipt = { status?: string; blockNumber?: string; logs?: { address?: string; topics?: string[]; data?: string; removed?: boolean }[] } | null;
type Block = { number?: string; timestamp?: string } | null;

/**
 * Reads a transaction and returns the total USDT it transferred to the deposit address
 * (several Transfer events to us in one transaction are added up).
 */
export async function inspectUsdtTransfer(cfg: BscConfig, txHash: string, fetchImpl: FetchLike = fetch): Promise<TransferInspection> {
  if (!TX_HASH_RE.test(txHash)) throw new AppError("INVALID_TX_HASH");
  const receipt = await rpc<Receipt>(cfg, "eth_getTransactionReceipt", [txHash], fetchImpl);
  if (!receipt || !receipt.blockNumber) return { state: "not_found" };
  if (receipt.status !== "0x1") return { state: "failed" };

  const token = cfg.usdtContract.toLowerCase();
  const to = addressTopic(cfg.depositAddress);
  let value = BigInt(0);
  let from = "";
  for (const log of receipt.logs ?? []) {
    const topics = (log.topics ?? []).map((t) => t.toLowerCase());
    if (log.removed || (log.address ?? "").toLowerCase() !== token) continue;
    if (topics.length !== 3 || topics[0] !== TRANSFER_TOPIC || topics[2] !== to) continue;
    if (!/^0x[0-9a-fA-F]{1,64}$/.test(log.data ?? "")) continue;
    value += BigInt(log.data as string);
    from = topicAddress(topics[1]);
  }
  if (value === BigInt(0)) return { state: "no_transfer" };

  const blockNumber = BigInt(receipt.blockNumber);
  const [block, finalizedBlock] = await Promise.all([
    rpc<Block>(cfg, "eth_getBlockByNumber", [receipt.blockNumber, false], fetchImpl),
    rpc<Block>(cfg, "eth_getBlockByNumber", ["finalized", false], fetchImpl),
  ]);
  if (!block?.timestamp || !finalizedBlock?.number) throw new AppError("CHAIN_UNAVAILABLE", "BSC RPC returned an incomplete block");
  return {
    state: "found",
    value,
    blockNumber,
    finalized: blockNumber <= BigInt(finalizedBlock.number),
    timestamp: new Date(Number(BigInt(block.timestamp)) * 1000),
    from,
  };
}
