/**
 * Creates (or promotes) an administrator account.
 *   npm run admin:create -- --email admin@yourdomain.tld --name "Jane Admin"
 * The password is read from ADMIN_PASSWORD or prompted on the terminal (never passed as an argument,
 * so it does not end up in the shell history).
 */
import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { db } from "../src/lib/db";
import { ensureAdmin, ensureRoles } from "../src/server/services/bootstrap";
import { passwordSchema, emailSchema } from "../src/server/validation";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const email = emailSchema.parse(arg("email") ?? process.env.ADMIN_EMAIL);
const name = arg("name") ?? "Platform Administrator";
let password = process.env.ADMIN_PASSWORD;
if (!password || process.argv.includes("--prompt")) {
  const rl = createInterface({ input: stdin, output: stdout });
  password = await rl.question("Admin password (min 10 chars, letters + digits): ");
  rl.close();
}
const parsed = passwordSchema.safeParse(password);
if (!parsed.success) {
  console.error("Password rejected:", parsed.error.issues.map((i) => i.message).join(", "));
  process.exit(1);
}

await ensureRoles(db);
const user = await ensureAdmin(db, email, parsed.data, name);
console.log(user.created
  ? `Administrator created: ${email} (id ${user.id}). Enable 2FA after the first login.`
  : `Existing account ${email} promoted to ADMIN (password unchanged).`);
await db.$disconnect();
