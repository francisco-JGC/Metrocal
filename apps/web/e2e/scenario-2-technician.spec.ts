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
  await expect(page.getByText('Calibración paso a paso')).toBeVisible();

  // Etapa 1: identificación (instrumento); etapa 2: ambiente.
  const stage = (name: string) => page.getByRole('button', { name, exact: false });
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
  const fillVisible = async () => {
    for (const [key, value] of Object.entries(values)) {
      const field = page.locator(`#in-${key}`);
      if (await field.count()) await field.fill(value);
    }
  };
  await fillVisible();
  await stage('2. Condiciones ambientales').click();
  await fillVisible();
  await stage('3. Patrones').click();

  // Etapa patrones: añadir la fila del punto 1 y la del empuje.
  await page.getByRole('button', { name: 'Añadir fila' }).first().click();
  await page.getByLabel('comp_punto_1 fila 1 codigo').fill('NI-MCPM-JM-02 (200g)');
  await page.getByRole('button', { name: 'Añadir fila' }).last().click();
  await page.getByLabel('empuje fila 1 codigo').fill('NI-MCPM-JM-02 (200g)');
  await stage('4. Puntos de calibración').click();

  // Linealidad (fila 2 = punto 1), después repetibilidad y excentricidad.
  await page.getByLabel('linealidad fila 1 indicacion').fill('0');
  await page.getByLabel('linealidad fila 1 sin_carga').fill('0');
  await page.getByLabel('linealidad fila 2 indicacion').fill('200.01');
  await page.getByLabel('linealidad fila 2 sin_carga').fill('0');
  await stage('5. Repetibilidad').click();
  await page.locator('#in-PuntoRep').fill('1');
  await stage('6. Excentricidad').click();
  await page.locator('#in-PuntoEcc').fill('1');
  await stage('5. Repetibilidad').click();
  for (let row = 1; row <= 5; row += 1) {
    await page
      .getByLabel(`repetibilidad fila ${row} indicacion`)
      .fill(['200.00', '200.01', '200.00', '199.99', '200.01'][row - 1] ?? '200');
    await page.getByLabel(`repetibilidad fila ${row} sin_carga`).fill('0');
  }
  await stage('6. Excentricidad').click();
  for (let row = 1; row <= 5; row += 1) {
    await page
      .getByLabel(`excentricidad fila ${row} indicacion`)
      .fill(['200.00', '200.02', '199.98', '200.01', '199.99'][row - 1] ?? '200');
    await page.getByLabel(`excentricidad fila ${row} sin_carga`).fill('0');
  }

  // El borrador se autoguarda: recargar y comprobar que sobrevive.
  await page.reload();
  await stage('2. Condiciones ambientales').click();
  await expect(page.locator('#in-c_general_i6')).toHaveValue('20.1');
  await stage('5. Repetibilidad').click();
  await expect(page.getByLabel('repetibilidad fila 1 indicacion')).toHaveValue('200.00');

  // Procesar en el motor real y consultar los resultados por punto.
  await stage('7. Resultados').click();
  await page.getByRole('button', { name: 'Procesar calibración' }).click();
  await expect(page.getByText('Resultados por punto')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('ok').first()).toBeVisible();
});
