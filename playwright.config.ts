import { defineConfig } from "@playwright/test";
import { testDatabase } from "./tests/database";
import { randomBytes } from "node:crypto";
const baseURL = "http://localhost:3187";
export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.ts",
  timeout: 60000,
  workers: 1,
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    command: "npm run start -- -p 3187",
    url: baseURL,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: testDatabase,
      NEXTAUTH_URL: baseURL,
      NEXTAUTH_SECRET: randomBytes(32).toString("hex"),
    },
  },
});
