/**
 * Simulation worker — a long-running process that drives the reward engine.
 *
 * Every SIMULATION_TICK_SECONDS (default 300 s) it calls runSimulation(), which
 * credits every CLOSED UTC day that has not been credited yet. The engine is
 * idempotent (unique (contract, day) + row locks), so running several workers,
 * the cron endpoint and manual admin runs at the same time never duplicates rewards.
 */
import "dotenv/config";
import { db } from "../src/lib/db";
import { runSimulation } from "../src/server/services/simulation";
import { logSystem } from "../src/server/services/audit";

const TICK_MS = Math.max(30, Number(process.env.SIMULATION_TICK_SECONDS ?? 300)) * 1000;
// Live mode: direct on-chain deposits are re-checked more often than rewards are distributed.
const DIRECT_TICK_MS = 60_000;
let stopping = false;
let timer: NodeJS.Timeout | null = null;

async function liveGuard() {
  if (process.env.PLATFORM_MODE !== "live") return;
  const { liveDatabaseProblems, liveGuardMessage } = await import("../src/server/services/live-guard");
  const problems = await liveDatabaseProblems(db);
  if (problems.length) {
    console.error(`[worker] ${liveGuardMessage(problems)}`);
    process.exit(1);
  }
}

async function tick() {
  const started = Date.now();
  try {
    const s = await runSimulation(db, { trigger: "SCHEDULER" });
    const line = `[worker] ${new Date().toISOString()} run=${s.runId} status=${s.status} target=${s.targetDate} created=${s.rewardsCreated} skipped=${s.rewardsSkipped} amount=${s.totalAmount} (${Date.now() - started} ms)`;
    if (s.status === "FAILED") console.error(line, s.error);
    else console.log(line);

  } catch (e) {
    console.error("[worker] run crashed", e);
    await logSystem(db, "ERROR", "worker", "Simulation worker tick crashed", { error: e instanceof Error ? e.message : String(e) }).catch(() => undefined);
  }
  if (!stopping) timer = setTimeout(tick, TICK_MS);
}

async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  if (timer) clearTimeout(timer);
  console.log(`[worker] ${signal} received, shutting down`);
  await db.$disconnect().catch(() => undefined);
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

console.log(`[worker] started — tick every ${TICK_MS / 1000}s (UTC). All rewards are SIMULATED demo values.`);
await logSystem(db, "INFO", "worker", "Simulation worker started", { tickSeconds: TICK_MS / 1000 }).catch(() => undefined);
void liveGuard().then(() => {
  void tick();
  if (process.env.PLATFORM_MODE === "live") {
    const directTick = async () => {
      try {
        const { processDirectDeposits } = await import("../src/server/services/direct-deposits");
        const p = await processDirectDeposits(db);
        if (p.checked || p.expired) console.log(`[worker] direct BEP20 deposits (on-chain / Binance): checked=${p.checked} credited=${p.credited} expired=${p.expired}`);
      } catch (e) {
        console.error("[worker] direct deposit check failed", e);
      }
      if (!stopping) setTimeout(directTick, DIRECT_TICK_MS);
    };
    setTimeout(directTick, DIRECT_TICK_MS);
  }
});
