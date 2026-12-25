import { existsSync } from "node:fs";
if (existsSync(".env")) process.loadEnvFile(".env");
const url = new URL(process.env.TEST_DATABASE_URL || "about:blank");
if (
  url.protocol !== "postgresql:" ||
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  url.pathname !== "/clientflow_test" ||
  url.search ||
  url.hash
)
  throw Error(
    "Set TEST_DATABASE_URL to a local clientflow_test database without URL options",
  );
process.env.DATABASE_URL = url.href;
export const testDatabase = url.href;
