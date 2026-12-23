import { expect, test } from '@playwright/test';
import { pilotVersionId, storageStateFor } from './helpers';

test.use({ storageState: storageStateFor('tecnico') });

/**
 * Escenario 2 — Técnico: captura y procesamiento de una calibración, con
 * borrador local recuperable y resultados por punto.
 */
test('el técnico captura, recupera el borrador y procesa', async ({ page }) => {
  await page.goto('/');
  const versionId = await pilotVersionId(page);
  await page.goto(`/calibrate/${versionId}`);
  await expect(page.getByText('Captura de calibración')).toBeVisible();

  // Condiciones ambientales e instrumento (solo entradas legítimas).
  const values: Record<string, string> = {
    UnidadEscala: 'g',
    UnidadPatron: 'g',
    c_calibracion_c16: '0.01',
    c_ku_e_e6: '0',
    PuntoRep: '1',
    PuntoEcc: '1',
    c_general_i6: '20.1',
    c_general_i7: '20.3',
    c_general_i11: '45',
    c_general_i12: '46',
    c_general_i16: '1013',
    c_general_i17: '1012',
  };
  for (const [key, value] of Object.entries(values)) {
    await page.locator(`#in-${key}`).fill(value);
  }

  // Seleccionar el patrón del punto 1: los bloques dinámicos nacen sin
  // filas, así que primero se añade la fila.
  const compCard = page.locator('section,div').filter({ hasText: /^comp_punto_1/ }).first();
  await page
    .getByRole('button', { name: 'Añadir fila' })
    .first()
    .click();
  await compCard.waitFor({ state: 'attached' });
  // Los botones "Añadir fila" aparecen por bloque en orden: comp_punto_1 es
  // el primero y empuje el último.
  await page.getByLabel('comp_punto_1 fila 1 codigo').fill('NI-MCPM-JM-02 (200g)');
  await page.getByRole('button', { name: 'Añadir fila' }).last().click();
  await page.getByLabel('empuje fila 1 codigo').fill('NI-MCPM-JM-02 (200g)');

  // Mediciones de linealidad (fila 2 = punto 1) y repetibilidad.
  await page.getByLabel('linealidad fila 1 indicacion').fill('0');
  await page.getByLabel('linealidad fila 1 sin_carga').fill('0');
  await page.getByLabel('linealidad fila 2 indicacion').fill('200.01');
  await page.getByLabel('linealidad fila 2 sin_carga').fill('0');
  for (let row = 1; row <= 5; row += 1) {
    await page
      .getByLabel(`repetibilidad fila ${row} indicacion`)
      .fill(['200.00', '200.01', '200.00', '199.99', '200.01'][row - 1] ?? '200');
    await page.getByLabel(`repetibilidad fila ${row} sin_carga`).fill('0');
    await page
      .getByLabel(`excentricidad fila ${row} indicacion`)
      .fill(['200.00', '200.02', '199.98', '200.01', '199.99'][row - 1] ?? '200');
    await page.getByLabel(`excentricidad fila ${row} sin_carga`).fill('0');
  }

  // El borrador se autoguarda: recargar y comprobar que sobrevive.
  await page.reload();
  await expect(page.locator('#in-c_general_i6')).toHaveValue('20.1');
  await expect(page.getByLabel('repetibilidad fila 1 indicacion')).toHaveValue('200.00');

  // Procesar en el motor real y consultar los resultados por punto.
  await page.getByRole('button', { name: 'Procesar calibración' }).click();
  await expect(page.getByText('Resultados por punto')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('ok').first()).toBeVisible();
});
