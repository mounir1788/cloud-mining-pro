import type { Instrumentation } from "next";

/** Fail fast on a misconfigured server instead of erroring on the first request. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { env } = await import("./lib/env");
  env(); // throws "Invalid environment configuration: …" listing every problem
  const { isLiveMode } = await import("./lib/mode");
  if (isLiveMode()) {
    const { db } = await import("./lib/db");
    const { liveDatabaseProblems, liveGuardMessage } = await import("./server/services/live-guard");
    const problems = await liveDatabaseProblems(db);
    if (problems.length) throw new Error(liveGuardMessage(problems));
  }
}

/** Server errors are recorded in the system log (admin → Logs → System). */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { db } = await import("./lib/db");
    const { logSystem } = await import("./server/services/audit");
    const e = err as { message?: string; digest?: string };
    await logSystem(db, "ERROR", "next", e.message?.slice(0, 500) ?? "Unhandled server error", {
      digest: e.digest,
      path: request.path.split("?")[0], // never log query strings (they may carry one-time tokens)
      method: request.method,
      routePath: context.routePath,
      routeType: context.routeType,
    });
  } catch {
    // never let error reporting crash the request pipeline
  }
};
