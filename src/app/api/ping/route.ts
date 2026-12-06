/**
 * Keep-awake probe for free hosts that sleep when idle (e.g. Render free plan): an external
 * monitor calls it every few minutes. It does not touch the database, so the free database can
 * still suspend between real visits. Exposes nothing.
 */
export const dynamic = "force-dynamic";

export function GET() {
  return new Response("ok", { headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
}
