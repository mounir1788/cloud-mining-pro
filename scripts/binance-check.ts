/**
 * Checks the Binance read-only connection used to match direct USDT (BEP20) deposits.
 * Usage: npm run binance:check
 * Reads only: the USDT deposit history of the last 30 days. Prints the network codes and addresses
 * it contains so you can confirm BINANCE_DEPOSIT_NETWORK and BSC_DEPOSIT_ADDRESS. Never prints secrets.
 */
import "dotenv/config";
import { env } from "../src/lib/env";
import { binanceConfig } from "../src/server/services/direct-deposits";
import { fetchUsdtDeposits } from "../src/server/integrations/binance";

async function main() {
  const e = env();
  const missing = [
    !e.BSC_DEPOSIT_ADDRESS && "BSC_DEPOSIT_ADDRESS (your Binance USDT deposit address on the BSC/BEP20 network)",
    !e.BINANCE_API_KEY && "BINANCE_API_KEY",
    !e.BINANCE_API_SECRET && "BINANCE_API_SECRET",
  ].filter(Boolean);
  if (missing.length) {
    console.error(`Not configured — missing: ${missing.join(", ")}`);
    process.exit(1);
  }
  const cfg = binanceConfig()!;
  const now = Date.now();
  const rows = await fetchUsdtDeposits(cfg, { startTime: now - 30 * 24 * 3600_000, endTime: now });
  console.log(`Connected to ${cfg.apiUrl}: ${rows.length} USDT deposit(s) in the last 30 days.`);
  const seen = new Map<string, number>();
  for (const r of rows) seen.set(`${r.network} → ${r.address || "(no address)"}`, (seen.get(`${r.network} → ${r.address || "(no address)"}`) ?? 0) + 1);
  for (const [k, n] of seen) console.log(`  ${k}: ${n}`);
  const matching = rows.filter((r) => r.network === cfg.network && (!r.address || r.address.toLowerCase() === cfg.depositAddress.toLowerCase()));
  console.log(`Deposits on network "${cfg.network}" to ${cfg.depositAddress}: ${matching.length}`);
  if (rows.length && !matching.length) {
    console.warn("None of the recent deposits match BINANCE_DEPOSIT_NETWORK + BSC_DEPOSIT_ADDRESS: check both values against the list above.");
  }
  if (!rows.length) console.log("No recent deposits: send a small USDT (BEP20) test transfer to the address, then run this again.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
