import { db } from "@/lib/db";
import { isLiveMode } from "@/lib/mode";
import { applyGatewayNotification, gatewayConfig } from "@/server/services/deposits";
import { verifyIpnSignature, type IpnPayload } from "@/server/integrations/nowpayments";
import { logSystem } from "@/server/services/audit";

/**
 * NOWPayments IPN (instant payment notification) endpoint — live mode only.
 * The body is trusted ONLY after its HMAC-SHA512 signature (x-nowpayments-sig) is verified
 * with NOWPAYMENTS_IPN_SECRET. Deposits are credited exclusively from here or by an admin.
 */
export async function POST(request: Request) {
  const cfg = gatewayConfig();
  if (!isLiveMode() || !cfg) return Response.json({ error: "payment gateway not configured" }, { status: 503 });

  const raw = await request.text();
  if (raw.length > 64_000) return Response.json({ error: "payload too large" }, { status: 413 });
  let payload: IpnPayload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }
  if (!verifyIpnSignature(payload, request.headers.get("x-nowpayments-sig"), cfg.ipnSecret)) {
    await logSystem(db, "WARN", "payments", "Rejected gateway notification with an invalid signature", { orderId: typeof payload?.order_id === "string" ? payload.order_id.slice(0, 40) : null });
    return Response.json({ error: "invalid signature" }, { status: 401 });
  }
  try {
    const outcome = await applyGatewayNotification(db, payload, cfg);
    return Response.json({ ok: true, outcome });
  } catch (e) {
    await logSystem(db, "ERROR", "payments", "Gateway notification processing failed", { error: e instanceof Error ? e.message : String(e) });
    return Response.json({ error: "processing failed" }, { status: 500 }); // the gateway retries
  }
}
