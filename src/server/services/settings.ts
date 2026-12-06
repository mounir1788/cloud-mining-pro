import { z } from "zod";
import type { DbOrTx } from "@/lib/db";
import { writeAudit, type Actor } from "./audit";

const decimalString = (min: number, max: number) =>
  z
    .string()
    .regex(/^\d{1,12}(\.\d{1,8})?$/)
    .refine((s) => Number(s) >= min && Number(s) <= max, { message: `Must be between ${min} and ${max}` });

const hashrateString = (max: number) =>
  z
    .string()
    .regex(/^\d{1,10}(\.\d{1,4})?$/)
    .refine((s) => Number(s) >= 0 && Number(s) <= max, { message: `Must be between 0 and ${max}` });

/** Every configurable platform parameter, its validator and default value. */
export const SETTING_DEFS = {
  "simulation.paused": { schema: z.boolean(), default: false },
  "simulation.rewardMultiplier": { schema: decimalString(0, 10), default: "1.0000" },
  "wallet.signupDemoCredit": { schema: decimalString(0, 100000), default: "500.00" },
  "deposits.autoConfirm": { schema: z.boolean(), default: true },
  "deposits.minAmount": { schema: decimalString(1, 1000000), default: "10.00" },
  "deposits.maxAmount": { schema: decimalString(1, 1000000), default: "10000.00" },
  "deposits.dailyLimit": { schema: decimalString(1, 10000000), default: "50000.00" },
  "withdrawals.minAmount": { schema: decimalString(1, 1000000), default: "10.00" },
  "withdrawals.maxAmount": { schema: decimalString(1, 1000000), default: "10000.00" },
  "plans.maxActivePerUser": { schema: z.number().int().min(1).max(100), default: 5 },
  "plans.welcomeBonusEnabled": { schema: z.boolean(), default: true },
  "auth.requireEmailVerification": { schema: z.boolean(), default: true },
  "auth.registrationOpen": { schema: z.boolean(), default: true },
  "security.adminRequire2fa": { schema: z.boolean(), default: false },
  // Live mode only.
  "live.farmCapacityTh": { schema: hashrateString(100_000_000), default: "0" },
  "live.maintenanceFeePercent": { schema: decimalString(0, 100), default: "0.00" },
  // Live mode — BaridiMob (Algérie Poste): the operator's account customers transfer DZD to, and the rate.
  // An empty RIP disables BaridiMob deposits. Transfers are checked by an operator (no public API is used).
  "baridimob.dzdPerUsd": { schema: decimalString(1, 1000000), default: "250.00" },
  "baridimob.withdrawalsEnabled": { schema: z.boolean(), default: true },
} as const;

export type SettingKey = keyof typeof SETTING_DEFS;
export type Settings = { [K in SettingKey]: z.infer<(typeof SETTING_DEFS)[K]["schema"]> };
export const SETTING_KEYS = Object.keys(SETTING_DEFS) as SettingKey[];

export function defaultSettings(): Settings {
  return Object.fromEntries(SETTING_KEYS.map((k) => [k, SETTING_DEFS[k].default])) as Settings;
}

export async function getSettings(db: DbOrTx): Promise<Settings> {
  const rows = await db.platformSetting.findMany();
  const result = defaultSettings() as Record<string, unknown>;
  for (const row of rows) {
    const def = SETTING_DEFS[row.key as SettingKey];
    if (!def) continue;
    const parsed = def.schema.safeParse(row.value);
    if (parsed.success) result[row.key] = parsed.data;
  }
  return result as Settings;
}

export async function getSetting<K extends SettingKey>(db: DbOrTx, key: K): Promise<Settings[K]> {
  const row = await db.platformSetting.findUnique({ where: { key } });
  const def = SETTING_DEFS[key];
  if (!row) return def.default as Settings[K];
  const parsed = def.schema.safeParse(row.value);
  return (parsed.success ? parsed.data : def.default) as Settings[K];
}

/** Validates, persists and audits a setting change (before/after kept forever). */
export async function updateSetting<K extends SettingKey>(
  db: DbOrTx,
  key: K,
  value: unknown,
  actor: Actor,
): Promise<Settings[K]> {
  const def = SETTING_DEFS[key];
  if (!def) throw new Error(`Unknown setting ${key}`);
  const parsed = def.schema.parse(value) as Settings[K];
  const before = await getSetting(db, key);
  await db.platformSetting.upsert({
    where: { key },
    create: { key, value: parsed as never, updatedById: actor.id },
    update: { value: parsed as never, updatedById: actor.id },
  });
  await writeAudit(db, actor, {
    action: "setting.update",
    entityType: "platform_setting",
    entityId: key,
    before: { value: before },
    after: { value: parsed },
  });
  return parsed;
}
