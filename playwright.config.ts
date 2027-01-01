import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60000,
  retries: 0,
  use: {
    baseURL: "http://127.0.0.1:3010",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        browserName: "chromium",
        channel: "chrome",
      },
    },
  ],
  webServer: {
    command: "pnpm next start -H 127.0.0.1 -p 3010",
    url: "http://127.0.0.1:3010/entrar",
    reuseExistingServer: false,
    timeout: 60000,
    env: {
      PGLITE_DATA_DIR: ".veste-data/pgdata-e2e",
    },
  },
});
