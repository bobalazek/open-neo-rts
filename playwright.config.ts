import { defineConfig } from "@playwright/test";

// biome-ignore lint/suspicious/noUndeclaredEnvVars: Both Playwright commands run outside Turbo.
const alpha = process.env.WEB_ALPHA === "1";
const baseURL = alpha ? "http://127.0.0.1:8787" : "http://localhost:4320";

// Browser tests live in apps/web/e2e as *.e2e.ts, a name `bun test` doesn't pick up.
export default defineConfig({
  testDir: "apps/web/e2e",
  testMatch: "**/*.e2e.ts",
  outputDir: "test-results",
  forbidOnly: !!process.env.CI,
  // Keep each browser's full gameplay journey on one worker.
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  use: {
    baseURL,
    trace: process.env.CI ? { mode: "retain-on-failure", screenshots: false } : "off",
  },
  webServer: {
    command: alpha ? "bun run preview" : "bun --cwd apps/web ./dev.ts",
    url: baseURL,
  },
  projects: [
    // Preserve the existing project name used by engine-specific fixtures.
    { name: "chromium", use: { browserName: "chromium", channel: "chrome" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
});
