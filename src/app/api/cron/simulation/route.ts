import { db } from "@/lib/db";
import { safeEqual } from "@/lib/ids";
import { runSimulation } from "@/server/services/simulation";
import { logSystem } from "@/server/services/audit";

/**
 * External scheduler hook (alternative or complement to the worker process).
 *   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://host/api/cron/simulation
 * Safe to call any number of times: the engine never credits a day twice.
 */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) {
    return Response.json({ error: "CRON_SECRET is not configured on this server" }, { status: 503 });
  }
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token || !safeEqual(token, secret)) {
    await logSystem(db, "WARN", "cron", "Rejected unauthenticated cron call").catch(() => undefined);
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const summary = await runSimulation(db, { trigger: "CRON_API" });
  // Live mode without a worker process (e.g. a free web host): the scheduler also re-checks direct deposits.
  let direct: unknown = undefined;
  if (process.env.PLATFORM_MODE === "live") {
    const { processDirectDeposits } = await import("@/server/services/direct-deposits");
    direct = await processDirectDeposits(db).catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
  }
  const live = process.env.PLATFORM_MODE === "live";
  return Response.json(
    live ? { ...summary, directDeposits: direct } : { demo: true, note: "Simulated rewards only — no real cryptocurrency.", ...summary },
    { status: summary.status === "FAILED" ? 500 : 200 },
  );
}

export function GET() {
  return Response.json({ error: "method not allowed" }, { status: 405, headers: { Allow: "POST" } });
}
