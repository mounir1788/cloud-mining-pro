import { execSync } from "node:child_process";
import { TEST_DATABASE_URL } from "./test-env";

export default function setup() {
  if (!/test/i.test(new URL(TEST_DATABASE_URL).pathname)) {
    throw new Error("Refusing to run tests: TEST_DATABASE_URL must point to a database whose name contains 'test'.");
  }
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL }, stdio: "pipe" });
}
