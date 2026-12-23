import { expect, test } from '@playwright/test';
import { storageStateFor } from './helpers';

test.use({ storageState: storageStateFor('metrologo') });

/**
 * Escenario 5 — Método genérico: construir un método sintético completo desde
 * la interfaz (bloques, fórmulas, formulario), procesar mediciones con el
 * motor real y generar su certificado.
 */
test('un método sintético nace, ejecuta y certifica desde la web', async ({ page }) => {
  await page.goto('/');
  const suffix = Date.now().toString().slice(-6);
  const code = `DEMO-E2E-${suffix}`;

  // Crear método y versión por la API de la interfaz (el formulario de alta
  // de métodos usa estas mismas rutas).
  const method = await (await page.request.post('/api/v1/methods', {
    data: { code, name: `Método E2E ${suffix}`, description: 'sintético de prueba E2E' },
  })).json() as { id: string };
  const version = await (await page.request.post('/api/v1/versions', {
    data: {
      method_id: method.id,
      label: 'e2e-v1',
      numeric_policy: { id: 'binary64-sin-redondeo-intermedio-v1' },
      notes: 'método sintético E2E',
    },
  })).json() as { id: string };

  // Desde el diseñador visual: bloque y variables con fórmulas.
  await page.goto(`/designer/${version.id}`);
  await page.getByLabel('Nuevo bloque').fill('medidas');
  await page.getByRole('button', { name: 'Crear bloque' }).click();
  await expect(page.locator('li').filter({ hasText: 'medidas' }).first()).toBeVisible();

  await page.getByLabel('Nombre').fill('valor');
  await page.getByLabel('Papel').selectOption('input');
  await page.getByLabel('Bloque (vacío = global)').selectOption('medidas');
  await page.getByRole('button', { name: 'Crear variable' }).click();
  await expect(page.locator('.react-flow__node', { hasText: 'medidas__valor' })).toBeVisible();

  await page.getByLabel('Nombre').fill('media');
  await page.getByLabel('Papel').selectOption('result');
  await page.getByLabel('Bloque (vacío = global)').selectOption('— global —');
  await page.getByLabel('Fórmula').fill('promedio(medidas__valor)');
  await page.getByRole('button', { name: 'Crear variable' }).click();
  await expect(page.locator('.react-flow__node', { hasText: 'media' }).first()).toBeVisible();

  // Formulario vinculado al bloque.
  await page.goto(`/forms/${version.id}`);
  await page.getByLabel('Vincular bloque').selectOption('medidas');
  await page.getByRole('button', { name: 'Guardar sección' }).click();
  await expect(page.locator('li').filter({ hasText: 'tabla_medidas' }).first()).toBeVisible();

  // Capturar mediciones con el formulario configurado y procesar.
  await page.goto(`/calibrate/${version.id}`);
  await page.getByRole('button', { name: 'Añadir fila' }).click();
  await page.getByRole('button', { name: 'Añadir fila' }).click();
  await page.getByLabel(/fila 1 valor/).fill('10');
  await page.getByLabel(/fila 2 valor/).fill('14');
  await page.getByRole('button', { name: 'Procesar calibración' }).click();
  await expect(page.getByText('ok').first()).toBeVisible({ timeout: 60_000 });

  // Certificado propio del método sintético, con su PDF.
  await page.goto(`/certificates/${version.id}`);
  await page.getByRole('button', { name: 'Nuevo perfil' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('e2e');
  await page.getByRole('button', { name: 'Guardar perfil' }).click();
  await expect(page.locator('li').filter({ hasText: 'e2e' }).first()).toBeVisible({ timeout: 15_000 });
  await page.getByLabel('Perfil del certificado').selectOption('e2e');
  await page.getByRole('button', { name: 'Generar PDF' }).click();
  await expect(page.getByText(/sha256/).first()).toBeVisible({ timeout: 60_000 });
});
