import { expect, test } from '@playwright/test';
import { pilotVersionId, storageStateFor } from './helpers';

test.use({ storageState: storageStateFor('metrologo') });

/**
 * Escenario 4 — Certificados: previsualizar, generar el PDF en el servidor,
 * descargarlo desde el navegador y verificar la marca de borrador.
 */
test('certificado: previsualización, PDF y descarga con marca de borrador', async ({ page }) => {
  await page.goto('/');
  const versionId = await pilotVersionId(page);
  await page.goto(`/certificates/${versionId}`);
  await expect(page.getByText('Diseñador de certificados')).toBeVisible();

  // Seleccionar perfil +ONA_kg y generar el PDF en el servidor.
  await page.getByLabel('Perfil del certificado').selectOption('+ONA_kg');
  await page.getByRole('button', { name: 'Generar PDF' }).click();
  await expect(page.getByText(/sha256/).first()).toBeVisible({ timeout: 60_000 });

  // Descargar el PDF y verificar que es un PDF real.
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Descargar PDF' }).first().click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(path).toBeTruthy();
  const { readFileSync } = await import('node:fs');
  const content = readFileSync(path!);
  expect(content.subarray(0, 5).toString()).toBe('%PDF-');

  // La previsualización lleva la marca de borrador obligatoria.
  const preview = await page.request.get(
    `/api/v1/runs/${await firstRun(page, versionId)}/certificate?profile=%2BONA_kg`,
  );
  const html = await preview.text();
  expect(html).toContain('BORRADOR — RESULTADOS NO VALIDADOS');
  expect(html).toContain('SIN VALIDEZ OFICIAL COMO CERTIFICADO DE CALIBRACIÓN');
});

async function firstRun(page: import('@playwright/test').Page, versionId: string) {
  const response = await page.request.get(`/api/v1/versions/${versionId}/runs`);
  const body = (await response.json()) as { items: Array<{ id: string }> };
  return body.items[0]!.id;
}
