import { defineConfig, devices } from "@playwright/test";

/**
 * Configuração dos E2E da Etapa 7 (revisão/ordenação).
 *
 * Estes testes são "gated": exigem o Playwright instalado e uma stack de
 * desenvolvimento rodando (API Go + Postgres + storage + Next). Não rodam no
 * `next build` nem no `go test`.
 *
 * Como rodar (documentado em ./README.md):
 *   npx playwright install
 *   E2E_BASE_URL=http://localhost:3000 npx playwright test -c e2e/playwright.config.ts
 */
export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.ts$/,
  timeout: 60_000,
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://localhost:3000",
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
  },
});