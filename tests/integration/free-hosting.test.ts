import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { db, resetDb, makeUser, key } from "../helpers/db";
import { parseSender, sendEmail } from "@/server/services/email";
import { POST as cronRoute } from "@/app/api/cron/simulation/route";
import { createDirectDeposit } from "@/server/services/direct-deposits";

// Placeholders used only in tests: no real key, address or mailbox.
const BREVO_KEY = "xkeysib-test-000000000000000000000000";

describe("e-mail through the Brevo HTTPS API (hosts that block SMTP)", () => {
  beforeEach(async () => {
    await resetDb();
    process.env.BREVO_API_KEY = BREVO_KEY;
    process.env.SMTP_FROM = "Cloud Mining Pro <no-reply@example.com>";
    delete process.env.SMTP_HOST;
  });
  afterEach(() => {
    delete process.env.BREVO_API_KEY;
    delete process.env.SMTP_FROM;
    vi.unstubAllGlobals();
  });

  it("parses the sender", () => {
    expect(parseSender("Cloud Mining Pro <no-reply@example.com>")).toEqual({ name: "Cloud Mining Pro", email: "no-reply@example.com" });
    expect(parseSender("no-reply@example.com")).toEqual({ email: "no-reply@example.com" });
    expect(parseSender("not an address")).toBeNull();
  });

  it("sends with the api-key header and records SENT; an API error is recorded as FAILED", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    let status = 201;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(status === 201 ? { messageId: "<m@x>" } : { code: "unauthorized" }), { status });
    }));
    const ok = await sendEmail(db, { to: "user@example.com", subject: "Hello", text: "Open https://x.test/verify-email?token=SECRET" });
    expect(ok.status).toBe("SENT");
    expect(calls[0].url).toBe("https://api.brevo.com/v3/smtp/email");
    expect((calls[0].init.headers as Record<string, string>)["api-key"]).toBe(BREVO_KEY);
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      sender: { name: "Cloud Mining Pro", email: "no-reply@example.com" },
      to: [{ email: "user@example.com" }],
      subject: "Hello",
      textContent: "Open https://x.test/verify-email?token=SECRET",
    });
    // The stored copy never contains the token.
    expect((await db.emailOutbox.findUniqueOrThrow({ where: { id: ok.id } })).text).not.toContain("SECRET");

    status = 401;
    const bad = await sendEmail(db, { to: "user@example.com", subject: "Hello", text: "x" });
    expect(bad.status).toBe("FAILED");
    expect((await db.emailOutbox.findUniqueOrThrow({ where: { id: bad.id } })).error).toContain("Brevo HTTP 401");
  });
});

describe("cron endpoint replaces the worker on a free web host", () => {
  beforeEach(async () => {
    await resetDb();
    process.env.CRON_SECRET = "cron-secret-for-tests-0000";
  });
  afterEach(() => {
    delete process.env.CRON_SECRET;
    delete process.env.PLATFORM_MODE;
  });
  const call = (token: string) => cronRoute(new Request("http://localhost/api/cron/simulation", { method: "POST", headers: { authorization: `Bearer ${token}` } }));

  it("refuses a wrong token", async () => {
    expect((await call("wrong-token-0000000000")).status).toBe(401);
  });

  it("in live mode also re-checks open direct deposits", async () => {
    process.env.PLATFORM_MODE = "live";
    process.env.BSC_DEPOSIT_ADDRESS = `0x${"a1".repeat(20)}`;
    process.env.BSC_RPC_URL = "https://rpc.test.invalid";
    try {
      const u = await makeUser();
      await createDirectDeposit(db, u.actor, { idempotencyKey: key() }, { config: { rpcUrl: "https://rpc.test.invalid", depositAddress: process.env.BSC_DEPOSIT_ADDRESS, usdtContract: "0x55d398326f99059fF775485246999027B3197955" }, binance: null });
      const res = await call("cron-secret-for-tests-0000");
      const body = await res.json();
      expect(body.demo).toBeUndefined();
      expect(body).toHaveProperty("directDeposits");
    } finally {
      delete process.env.BSC_DEPOSIT_ADDRESS;
      delete process.env.BSC_RPC_URL;
    }
  });
});
