import { defineConfig, devices } from '@playwright/test';

/**
 * Pruebas E2E con navegador real contra el entorno local completo
 * (gateway + web + API + motor + PostgreSQL + PDF). No se simula nada.
 */
export default defineConfig({
  globalSetup: './e2e/global-setup.ts',
  testDir: './e2e',
  timeout: 120_000,
  // La definición del método piloto pesa (495 variables, 28 tablas): las
  // aserciones tras una mutación esperan a su refetch.
  expect: { timeout: 25_000 },
  retries: 1,
  // Los escenarios comparten datos (método demo, sesiones): en serie.
  workers: 1,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'chromium-movil', use: { ...devices['Pixel 7'] } },
    { name: 'webkit-desktop', use: { ...devices['Desktop Safari'] } },
  ],
});
