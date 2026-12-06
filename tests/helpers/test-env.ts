import { config as loadEnv } from "dotenv";

// TEST_DATABASE_URL may come from the shell or from .env (see .env.example).
loadEnv({ quiet: true });

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  throw new Error(
    "TEST_DATABASE_URL is not set. Point it to a dedicated PostgreSQL database whose name contains 'test' " +
      "(it is migrated and truncated by the test suite), e.g. postgresql://user:pass@localhost:5432/cloud_mining_test?schema=public",
  );
}
export const TEST_DATABASE_URL: string = url;
