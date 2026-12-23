import { expect, test } from '@playwright/test';
import { loginByForm, pilotVersionId } from './helpers';

/**
 * Escenario 3 — Auditor: consulta la bitácora, inspecciona una ejecución y
 * no puede modificar nada.
 */
test('el auditor consulta y no puede modificar', async ({ page }) => {
  await loginByForm(page, 'auditor@metrocal.local');

  // Bitácora con identidad real.
  await page.getByRole('link', { name: 'Auditoría' }).first().click();
  await expect(page.getByText('Auditoría de acciones')).toBeVisible();
  await expect(page.locator('details').first()).toBeVisible({ timeout: 15_000 });

  // Inspección de una ejecución: trazabilidad y versiones.
  const versionId = await pilotVersionId(page);
  const runsResponse = await page.request.get(`/api/v1/versions/${versionId}/runs`);
  const runs = (await runsResponse.json()) as { items: Array<{ id: string }> };
  await page.goto(`/laboratory/${versionId}`);
  await expect(page.getByText('fase2c-v1').first()).toBeVisible();

  // Lectura permitida por API, escritura prohibida (403 del backend).
  const read = await page.request.get(`/api/v1/runs/${runs.items[0]!.id}`);
  expect(read.ok()).toBeTruthy();
  const write = await page.request.put(`/api/v1/versions/${versionId}/variables`, {
    data: { key: 'intrusa', role: 'input', data_type: 'number' },
  });
  expect(write.status()).toBe(403);

  // La interfaz no le ofrece acciones de edición.
  await page.goto(`/versions/${versionId}`);
  await expect(page.getByRole('button', { name: 'Clonar versión' })).toHaveCount(0);
});
