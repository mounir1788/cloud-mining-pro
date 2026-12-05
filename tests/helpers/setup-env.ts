import { TEST_DATABASE_URL } from "./test-env";

process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.APP_SECRET ??= "test-app-secret-test-app-secret-test-app-secret";
process.env.APP_URL = "http://localhost:3000";
delete process.env.SMTP_HOST;
(process.env as Record<string, string>).NODE_ENV = "test";
