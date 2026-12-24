import { defineConfig } from "@playwright/test"

const url = "http://localhost:8092"

// The tests run against the built site and the real API with a real Postgres.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: 3,
  timeout: 45_000,
  use: { baseURL: url, trace: "retain-on-failure" },
  webServer: {
    command: "rm -rf ../.local/e2e-db && go build -o ../.local/e2e ./cmd/dev && exec ../.local/e2e",
    cwd: "../api",
    env: { PORT: "8092", DEV_DB: "../.local/e2e-db", WEB_DIR: "../web/dist", SCRIPT_HOST: "http://127.0.0.1:8093" },
    url: `${url}/api/health`,
    timeout: 120_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
  },
})
