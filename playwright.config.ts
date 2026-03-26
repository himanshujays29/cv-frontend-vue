import { defineConfig } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4100";
const useExternalServer = process.env.PLAYWRIGHT_USE_EXTERNAL_SERVER === "1";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL,
    viewport: {
      width: 1440,
      height: 960,
    },
    trace: "on-first-retry",
  },
  webServer: useExternalServer
    ? undefined
    : {
        command: "npx cross-env VITE_SIM_VERSION=src vite --host 127.0.0.1 --port 4100 --strictPort",
        url: "http://127.0.0.1:4100",
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
