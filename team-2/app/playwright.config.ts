import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

const analyticsTest = process.env.BLOOM_ANALYTICS_TEST === "1";

export default defineConfig({
  testDir: analyticsTest ? "./tests/analytics" : "./tests/browser",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:3100",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined) },
  },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3100",
    url: "http://127.0.0.1:3100",
    reuseExistingServer: false,
    timeout: 120000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "https://bloom-test.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_browser_test",
      NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: analyticsTest ? "phc_connection_test" : "",
      NEXT_PUBLIC_POSTHOG_HOST: analyticsTest ? "https://posthog-test.invalid" : "",
    },
  },
});
