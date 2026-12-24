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

  // Con referencia rellena, cada avance de etapa guarda también en el servidor.
  const reference = `TEC-${Date.now()}`;
  await page.locator('#adm-reference').fill(reference);
  await page.locator('#in-UnidadEscala').selectOption('g');

  // Etapa 1: identificación (instrumento); etapa 2: ambiente.
  const stage = (name: string) => page.getByRole('button', { name, exact: false });
  const values: Record<string, string> = {
    c_calibracion_c16: '0.01',
    c_ku_e_e6: '0',
    c_general_i6: '20.1',
    c_general_i11: '45',
    c_general_i16: '1013',
  };
  // Las lecturas FINALES de ambiente se capturan al terminar las mediciones
  // (hasta entonces el asistente las bloquea, como el cuaderno de campo real).
  const finalValues: Record<string, string> = {
    c_general_i7: '20.3',
    c_general_i12: '46',
    c_general_i17: '1012',
  };
  const fill = async (entries: Record<string, string>) => {
    for (const [key, value] of Object.entries(entries)) {
      const field = page.locator(`#in-${key}`);
      if (await field.count()) await field.fill(value);
    }
  };
  const fillVisible = async () => fill(values);
  await fillVisible();
  await stage('2. Condiciones ambientales').click();
  await fillVisible();

  // Orden físico del laboratorio: excentricidad y repetibilidad primero.
  await stage('3. Excentricidad').click();
  await page.locator('#in-PuntoEcc').selectOption('1');
  for (let row = 1; row <= 5; row += 1) {
    await page
      .getByLabel(`excentricidad fila ${row} indicacion`)
      .fill(['200.00', '200.02', '199.98', '200.01', '199.99'][row - 1] ?? '200');
    await page.getByLabel(`excentricidad fila ${row} sin_carga`).fill('0');
  }
  await stage('4. Repetibilidad').click();
  await page.locator('#in-PuntoRep').selectOption('1');
  for (let row = 1; row <= 5; row += 1) {
    await page
      .getByLabel(`repetibilidad fila ${row} indicacion`)
      .fill(['200.00', '200.01', '200.00', '199.99', '200.01'][row - 1] ?? '200');
    await page.getByLabel(`repetibilidad fila ${row} sin_carga`).fill('0');
  }

  // Puntos de calibración: linealidad + composición por punto + empuje.
  await stage('5. Puntos de calibración').click();
  await page.getByLabel('linealidad fila 1 indicacion').fill('0');
  await page.getByLabel('linealidad fila 1 sin_carga').fill('0');
  await page.getByLabel('linealidad fila 2 indicacion').fill('200.01');
  await page.getByLabel('linealidad fila 2 sin_carga').fill('0');
  await page.getByText(/^Composición del punto 1\s/).click();
  await page.getByRole('button', { name: 'Añadir fila' }).first().click();
  await page.getByLabel('comp_punto_1 fila 1 codigo').fill('NI-MCPM-JM-02 (200g)');
  await page.getByText('Patrones en uso (para el empuje del aire)').click();
  await page.getByRole('button', { name: 'Añadir fila' }).last().click();
  await page.getByLabel('empuje fila 1 codigo').fill('NI-MCPM-JM-02 (200g)');

  // Con las mediciones completas se capturan las finales de ambiente.
  await stage('2. Condiciones ambientales').click();
  await fill(finalValues);

  // El borrador se autoguarda: recargar y comprobar que sobrevive.
  await page.reload();
  await stage('2. Condiciones ambientales').click();
  await expect(page.locator('#in-c_general_i6')).toHaveValue('20.1');
  await stage('4. Repetibilidad').click();
  await expect(page.getByLabel('repetibilidad fila 1 indicacion')).toHaveValue('200.00');

  // «Avanzar = guardar»: la captura ya vive en el servidor. Se borra el
  // borrador local y se CONTINÚA desde Calibraciones: todo vuelve del servidor.
  await stage('2. Condiciones ambientales').click(); // sincroniza el estado final
  // Esperar a que el SERVIDOR tenga la última sincronización (la cola drena
  // con reintentos; un sleep fijo es una carrera bajo carga).
  await expect(async () => {
    const sessions = await (await page.request.get('/api/v1/sessions')).json() as {
      items: Array<{ id: string; reference: string }>;
    };
    const mine = sessions.items.find((item) => item.reference === reference);
    expect(mine).toBeTruthy();
    const held = await (await page.request.get(`/api/v1/sessions/${mine!.id}`)).json() as {
      inputs: Record<string, { kind: string; value?: unknown }>;
    };
    const linealidad = held.inputs['linealidad__indicacion'];
    expect(linealidad?.kind).toBe('array');
    const cells = linealidad!.value as Array<{ kind: string; value?: number }>;
    expect(cells[1]?.value).toBe(200.01);
  }).toPass({ timeout: 90_000 });
  await page.evaluate(() => localStorage.clear());
  await page.goto('/calibrations');
  await expect(page.getByText(reference).first()).toBeVisible({ timeout: 20_000 });
  await page
    .locator('tr', { hasText: reference })
    .getByRole('link', { name: 'Continuar' })
    .click();
  await expect(page.getByText('Calibración paso a paso')).toBeVisible();
  await stage('2. Condiciones ambientales').click();
  await expect(page.locator('#in-c_general_i6')).toHaveValue('20.1', { timeout: 15_000 });
  await stage('4. Repetibilidad').click();
  // El servidor devuelve el NÚMERO (200), no el texto tecleado (200.00): el
  // valor es idéntico; los decimales de presentación los pone la resolución.
  await expect(page.getByLabel('repetibilidad fila 1 indicacion')).toHaveValue('200');
  // Las finales se recapturan (no se habían sincronizado todavía).
  await stage('2. Condiciones ambientales').click();
  await fill(finalValues);

  // Procesar en el motor real y consultar los resultados por punto.
  await stage('6. Resultados').click();
  await page.getByRole('button', { name: 'Procesar calibración' }).click();
  await expect(page.getByText('Resultados por punto')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('ok').first()).toBeVisible();
});
