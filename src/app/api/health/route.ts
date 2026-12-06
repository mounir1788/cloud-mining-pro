import { db } from "@/lib/db";
import { platformMode } from "@/lib/mode";

/** Liveness/readiness probe for Docker and load balancers. Exposes no secrets. */
export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    const lastRun = await db.simulationRun.findFirst({ orderBy: { startedAt: "desc" }, select: { startedAt: true, status: true } });
    return Response.json(
      { status: "ok", database: "ok", mode: platformMode(), demo: platformMode() === "simulation", time: new Date().toISOString(), lastSimulationRun: lastRun },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ status: "error", database: "unreachable", time: new Date().toISOString() }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
