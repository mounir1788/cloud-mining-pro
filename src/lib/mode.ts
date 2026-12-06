/**
 * Platform operating mode.
 *  - "simulation" (default): demo wallet, formula-based simulated rewards, permanent DEMO notice.
 *  - "live": rewards come ONLY from the farm's actual pool earnings recorded by an administrator,
 *    sales are capped by the farm's real capacity, deposits go through a licensed payment gateway
 *    and withdrawals are paid by an operator who records the real transfer reference.
 * Read at runtime (not inlined at build time), server side only.
 */
export type PlatformMode = "simulation" | "live";

export function platformMode(): PlatformMode {
  return process.env.PLATFORM_MODE === "live" ? "live" : "simulation";
}

export function isLiveMode(): boolean {
  return platformMode() === "live";
}
