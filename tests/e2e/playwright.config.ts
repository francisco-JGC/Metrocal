import { defineConfig, devices } from '@playwright/test';

/**
 * Pruebas extremo a extremo contra el entorno levantado con `make up`.
 *
 * Estado: configurado, **sin ejecutar todavía**. Requiere descargar los
 * navegadores (`npm run install-browsers --workspace=@metrocal/e2e`) y se
 * incorporará a la integración continua en la fase 5, cuando existan
 * pantallas de negocio que probar.
 */
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:8080';

export default defineConfig({
  testDir: './specs',
  // Las pruebas no comparten estado: pueden ejecutarse en paralelo.
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    locale: 'es-MX',
    timezoneId: 'America/Mexico_City',
  },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'] } },
    // La captura en campo es móvil: se prueba en un perfil de teléfono real.
    { name: 'movil', use: { ...devices['Pixel 7'] } },
  ],
});
