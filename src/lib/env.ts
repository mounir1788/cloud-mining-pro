import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_URL: z.string().url().default("http://localhost:3000"),
  APP_SECRET: z.string().min(32, "APP_SECRET must be at least 32 characters"),
  CRON_SECRET: z.string().min(16).optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  SMTP_SECURE: z.enum(["true", "false"]).optional(),
  // Brevo transactional e-mail over HTTPS (for hosts that block SMTP ports, e.g. Render's free plan).
  BREVO_API_KEY: z.string().min(20).optional(),
  TRUST_PROXY: z.enum(["true", "false"]).optional(),
  PLATFORM_MODE: z.enum(["simulation", "live"]).optional(),
  // Live mode — NOWPayments (licensed crypto payment gateway). Both are required to accept deposits.
  NOWPAYMENTS_API_KEY: z.string().min(8).optional(),
  NOWPAYMENTS_IPN_SECRET: z.string().min(8).optional(),
  NOWPAYMENTS_API_URL: z.string().url().default("https://api.nowpayments.io/v1"),
  NOWPAYMENTS_PRICE_CURRENCY: z.string().regex(/^[a-z]{3,6}$/).default("usd"),
  // Coin the customer pays with on the gateway page. "usdtbsc" = USDT on BNB Smart Chain (BEP20).
  // Set to "any" to let the customer choose any coin supported by the gateway.
  NOWPAYMENTS_PAY_CURRENCY: z.string().regex(/^[a-z0-9]{2,20}$/).default("usdtbsc"),
  // Live mode — direct USDT (BEP20) transfers to the operator's own BNB Smart Chain address,
  // verified on-chain through a JSON-RPC endpoint. Address + RPC URL are required to enable it.
  BSC_DEPOSIT_ADDRESS: z.string().regex(/^0x[0-9a-fA-F]{40}$/, "must be a 0x… BNB Smart Chain address").optional(),
  BSC_RPC_URL: z.string().url().optional(),
  BSC_USDT_CONTRACT: z.string().regex(/^0x[0-9a-fA-F]{40}$/).default("0x55d398326f99059fF775485246999027B3197955"),
  // Live mode — optional: the operator's own Binance account receives the direct transfers
  // (BSC_DEPOSIT_ADDRESS = the account's USDT BEP20 deposit address). A READ-ONLY API key lets the
  // platform match incoming deposits automatically, including Binance-to-Binance internal transfers.
  BINANCE_API_KEY: z.string().min(16).optional(),
  BINANCE_API_SECRET: z.string().min(16).optional(),
  BINANCE_API_URL: z.string().url().default("https://api.binance.com"),
  BINANCE_DEPOSIT_NETWORK: z.string().regex(/^[A-Z0-9_]{2,20}$/).default("BSC"),
  // Live mode — Antpool read-only API key (connection test only; see docs/LIVE_MODE.md).
  ANTPOOL_API_KEY: z.string().optional(),
  ANTPOOL_API_SECRET: z.string().optional(),
  ANTPOOL_USER_ID: z.string().optional(),
  ANTPOOL_COIN: z.string().default("BTC"),
});

export type Env = z.infer<typeof schema>;
let cached: Env | null = null;

/** Validated server environment. Never import from client components. */
export function env(): Env {
  if (cached) return cached;
  // Treat empty strings (e.g. `CRON_SECRET=` in docker compose) as "not set".
  const raw = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ""));
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  cached = parsed.data;
  return cached;
}

export function smtpConfigured(): boolean {
  const e = env();
  return Boolean((e.SMTP_HOST || e.BREVO_API_KEY) && e.SMTP_FROM);
}

export function isSecureCookies(): boolean {
  return env().APP_URL.startsWith("https://");
}

export function gatewayConfigured(): boolean {
  const e = env();
  return Boolean(e.NOWPAYMENTS_API_KEY && e.NOWPAYMENTS_IPN_SECRET);
}

/** Direct transfers: the deposit address plus at least one way to verify them (blockchain RPC or Binance API). */
export function bscDirectConfigured(): boolean {
  const e = env();
  return Boolean(e.BSC_DEPOSIT_ADDRESS && (e.BSC_RPC_URL || binanceConfigured()));
}

/** On-chain verification of a customer-entered transaction hash. */
export function bscRpcConfigured(): boolean {
  const e = env();
  return Boolean(e.BSC_DEPOSIT_ADDRESS && e.BSC_RPC_URL);
}

/** Automatic matching against the operator's Binance deposit history (read-only key). */
export function binanceConfigured(): boolean {
  const e = env();
  return Boolean(e.BSC_DEPOSIT_ADDRESS && e.BINANCE_API_KEY && e.BINANCE_API_SECRET);
}

export function antpoolConfigured(): boolean {
  const e = env();
  return Boolean(e.ANTPOOL_API_KEY && e.ANTPOOL_API_SECRET && e.ANTPOOL_USER_ID);
}
