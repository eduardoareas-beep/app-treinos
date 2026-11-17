import { defineConfig, devices } from "@playwright/test";

// Testes de ponta a ponta contra o Supabase de produção, usando as contas de
// teste de .env.test.local (criadas só para isso — ver e2e/fixtures.ts).
// O servidor local sobe com .env.local, que já aponta pro mesmo projeto.
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000, // contra produção de verdade, não localhost mockado — dá mais folga
  fullyParallel: false, // as contas de teste são compartilhadas entre arquivos
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3011",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run dev -- -p 3011",
        url: "http://localhost:3011",
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
});
