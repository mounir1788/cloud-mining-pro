import { db } from "@/lib/db";
import { ensureRoles } from "@/server/services/bootstrap";
import { SETTING_DEFS, SETTING_KEYS, type SettingKey } from "@/server/services/settings";
import { createWallet } from "@/server/services/ledger";
import { hashPassword } from "@/server/auth/password";

export { db };

/** Wipes the TEST database (guarded) and re-creates reference data. */
export async function resetDb() {
  const url = process.env.DATABASE_URL ?? "";
  if (!/test/i.test(new URL(url).pathname)) throw new Error("resetDb() refused: not a test database");
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length) {
    await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
  }
  await ensureRoles(db);
  for (const key of SETTING_KEYS) {
    await db.platformSetting.create({ data: { key, value: SETTING_DEFS[key].default as never } });
  }
  await db.miningPlan.create({
    data: { slug: "starter", name: "Starter", hashrateTh: "10", durationDays: 30, priceUsdt: "30", dailyRewardPerTh: "0.055" },
  });
  await db.miningPlan.create({
    data: { slug: "short", name: "Short", hashrateTh: "50", durationDays: 3, priceUsdt: "100", dailyRewardPerTh: "0.06" },
  });
  await db.miningPlan.create({
    data: { slug: "welcome-bonus", name: "Welcome Bonus", hashrateTh: "0.5", durationDays: 30, priceUsdt: "0", dailyRewardPerTh: "0.055", isActive: false },
  });
}

export async function setSettingRaw(key: SettingKey, value: unknown) {
  await db.platformSetting.upsert({ where: { key }, create: { key, value: value as never }, update: { value: value as never } });
}

let counter = 0;
/** Fast user factory (bypasses registration) with an empty wallet. */
export async function makeUser(opts: { role?: "USER" | "SUPPORT" | "ADMIN"; verified?: boolean; email?: string } = {}) {
  const n = ++counter; // captured synchronously (safe with concurrent calls)
  const role = await db.role.findUniqueOrThrow({ where: { name: opts.role ?? "USER" } });
  const user = await db.user.create({
    data: {
      email: opts.email ?? `user${n}-${Date.now()}@test.local`,
      passwordHash: await hashPassword("Password-123"),
      roleId: role.id,
      emailVerifiedAt: opts.verified === false ? null : new Date(),
      profile: { create: { fullName: `Test User ${n}` } },
    },
  });
  await db.$transaction((tx) => createWallet(tx, user.id));
  return { ...user, actor: { id: user.id, email: user.email } };
}

export function key(prefix = "k") {
  return `${prefix}${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`.slice(0, 40);
}
