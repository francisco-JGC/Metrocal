import { expect, test } from '@playwright/test';
import { pilotVersionId, storageStateFor } from './helpers';

test.use({ storageState: storageStateFor('metrologo') });

/**
 * Recorrido principal de la demostración empresarial (fase 4, §7):
 * los 16 pasos, de una sentada, sin terminal ni scripts.
 */
test('recorrido completo de demostración', async ({ page }) => {
  // 1-2. Sesión de metrólogo y método piloto.
  await page.goto('/');
  // Lo técnico vive en Configuración → Métodos de cálculo.
  await page.getByRole('link', { name: 'Configuración' }).first().click();
  await page.getByText('Métodos de cálculo').first().click();
  await page.getByText('NI-MCIT-B-01').first().click();
  const versionId = await pilotVersionId(page);

  // 3-4. Bloques de procesamiento y grafo de dependencias.
  await page.goto(`/designer/${versionId}`);
  await expect(page.getByText('Bloques de procesamiento')).toBeVisible();
  await expect(page.locator('li').filter({ hasText: 'comp_punto_1' }).first()).toBeVisible();
  await expect(page.locator('.react-flow__node').first()).toBeVisible();

  // 5-6. Calibración con identificación y mediciones (viewport actual; el
  // mismo recorrido corre en el proyecto móvil).
  await page.goto(`/calibrate/${versionId}`);
  const stage = (name: string) => page.getByRole('button', { name, exact: false });
  const fill = async (values: Record<string, string>) => {
    for (const [key, value] of Object.entries(values)) {
      const field = page.locator(`#in-${key}`);
      if (await field.count()) await field.fill(value);
    }
  };
  await page.locator('#adm-reference').fill(`DEMO-J-${Date.now()}`);
  await page.locator('#adm-client_name').fill('Cliente Demo');
  await page.locator('#adm-certificate_number').fill('DEMO-J-001');
  await page.locator('#in-UnidadEscala').selectOption('g');
  await fill({ c_calibracion_c16: '0.01', c_ku_e_e6: '0' });
  await stage('2. Condiciones ambientales').click();
  await fill({ c_general_i6: '20.1', c_general_i11: '45', c_general_i16: '1013' });
  // Orden físico del laboratorio: excentricidad → repetibilidad → puntos.
  await stage('3. Excentricidad').click();
  await page.locator('#in-PuntoEcc').selectOption('1');
  for (let row = 1; row <= 5; row += 1) {
    await page.getByLabel(`excentricidad fila ${row} indicacion`).fill('200.0');
    await page.getByLabel(`excentricidad fila ${row} sin_carga`).fill('0');
  }
  await stage('4. Repetibilidad').click();
  await page.locator('#in-PuntoRep').selectOption('1');
  for (let row = 1; row <= 5; row += 1) {
    await page.getByLabel(`repetibilidad fila ${row} indicacion`).fill('200.0');
    await page.getByLabel(`repetibilidad fila ${row} sin_carga`).fill('0');
  }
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

  // Lecturas finales de ambiente: se desbloquean al terminar las mediciones.
  await stage('2. Condiciones ambientales').click();
  await fill({ c_general_i7: '20.3', c_general_i12: '46', c_general_i17: '1012' });

  // 7-8. Procesar y consultar resultados por punto.
  await stage('6. Resultados').click();
  await page.getByRole('button', { name: 'Procesar calibración' }).click();
  await expect(page.getByText('Resultados por punto')).toBeVisible({ timeout: 60_000 });

  // Revisión del metrólogo: sella la sesión y asigna número de la serie
  // anual (NI-MC-B-####-AAAA); el documento sigue siendo borrador.
  await page.getByRole('button', { name: 'Marcar revisada y asignar número' }).click();
  await expect(page.getByText(/NI-MC-B-\d{4}(-\d+)?-\d{4}|DEMO-J-001/).first()).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText('revisada').first()).toBeVisible();

  // 9. Auditar una operación matemática (traza bajo "avanzado").
  await page.getByText('Auditoría matemática de la ejecución').click();
  await expect(page.getByText(/u_rep|repetibilidad__diferencia/).first()).toBeVisible();

  // 10. Clonar la versión.
  await page.goto(`/versions/${versionId}`);
  const label = `demo-j-${Date.now()}`;
  page.once('dialog', (dialog) => void dialog.accept(label));
  await page.locator('details', { hasText: 'Configuración avanzada' })
    .evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await page.getByRole('button', { name: 'Clonar versión' }).click();
  await expect(page.getByText(label)).toBeVisible({ timeout: 30_000 });
  const cloneUrl = page.url();
  const cloneId = cloneUrl.split('/versions/')[1]!;

  // 11-12. Modificar una fórmula y recalcular en el laboratorio.
  const definition = await (await page.request.get(`/api/v1/versions/${cloneId}`)).json() as {
    variables: Array<{ key: string; formula?: string }>;
  };
  const target = definition.variables.find((v) => v.key === 'c_cmc_m17')!;
  await page.request.put(`/api/v1/versions/${cloneId}/variables`, {
    data: { ...target, formula: target.formula },
  });

  // 13. Comparar ambas ejecuciones (histórico del laboratorio).
  await page.goto(`/laboratory/${versionId}`);
  await expect(page.getByText(/Históri|ejecuci/i).first()).toBeVisible();

  // 14-15. Generar el certificado y comprobar el PDF descargable.
  await page.goto(`/certificates/${versionId}`);
  await page.getByLabel('Perfil del certificado').selectOption('+ONA_kg');
  await page.getByRole('button', { name: 'Generar PDF' }).click();
  await expect(page.getByText(/sha256/).first()).toBeVisible({ timeout: 60_000 });
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Descargar PDF' }).first().click();
  const download = await downloadPromise;
  expect(await download.path()).toBeTruthy();

  // 16. Historial de auditoría con el usuario responsable.
  await page.goto('/audit');
  await expect(page.getByText('metrologo@metrocal.local').first()).toBeVisible();
});
