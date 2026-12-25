import { defineConfig } from "vitest/config";
import { testDatabase } from "./tests/database";
export default defineConfig({
  resolve: { alias: { "@": process.cwd() + "/src" } },
  test: { env: { DATABASE_URL: testDatabase } },
});
