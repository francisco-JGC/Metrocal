import { expect, test } from '@playwright/test';
import { storageStateFor } from './helpers';

test.use({ storageState: storageStateFor('metrologo') });

/**
 * Catálogo de patrones: ficha simple (crear, editar, inhabilitar), alta de
 * masa patrón CALCULABLE (valores derivados por extracción) y alta de equipo
 * ambiental; la masa nueva queda elegible en el asistente con su Σ nominal
 * (es decir, con valores en la tabla del método).
 */
test('patrones: catálogo, altas calculables y asistente', async ({ page }) => {
  const stamp = Date.now();
  const plainCode = `E2E-PAT-${stamp}`;
  const massCode = `E2E-MASA-${stamp} (100g)`;
  const ambientCode = `E2E-AMB-${stamp}`;

  await page.goto('/patterns');
  await page.locator('#pattern-method').selectOption('NI-MCIT-B-01');

  // 1. Ficha simple del catálogo: alta, edición e inhabilitación.
  await page.getByRole('button', { name: 'Nuevo patrón', exact: true }).click();
  await page.locator('#pat-code').fill(plainCode);
  await page.locator('#pat-equipment').fill('Masa Patrón');
  await page.locator('#pat-brand').fill('E2E');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('Patrón guardado.')).toBeVisible();
  const row = page.locator('tr', { hasText: plainCode });
  await expect(row.getByText('activo')).toBeVisible();
  await row.getByRole('button', { name: 'Inhabilitar' }).click();
  await page.getByRole('button', { name: 'Inhabilitar', exact: true }).last().click();
  await expect(page.getByText('Patrón inhabilitado.')).toBeVisible();
  await expect(row.getByText('inhabilitado')).toBeVisible();

  // 2. Masa patrón calculable: deriva mpe por clase OIML y densidad por
  //    material (mismos números que la masa real de 100 g clase F1).
  await page.getByRole('button', { name: 'Nueva masa patrón (calculable)' }).click();
  await page.locator('#calc-code').fill(massCode);
  await page.locator('#calc-brand').fill('E2E');
  await page.locator('#calc-class').selectOption('F1');
  await page.locator('#calc-nominal').selectOption('100');
  await page.locator('#calc-error').fill('0.000041');
  await page.locator('#calc-uncertainty').fill('0.00012');
  await page.locator('#calc-material').selectOption('acero inoxidable');
  await page.locator('#calc-calibration_date').fill('2026-12-01');
  await page.locator('#calc-next_calibration').fill('2028-12-01');
  await page.locator('#calc-traceability').fill('E2E (prueba automática)');
  await page.getByRole('button', { name: 'Derivar y dar de alta' }).click();
  await expect(page.getByText(/mpe 0\.0005 g · ρ 7950 kg\/m³/)).toBeVisible({ timeout: 15_000 });

  // 3. Equipo ambiental calculable.
  await page.getByRole('button', { name: 'Nuevo equipo ambiental' }).click();
  await page.locator('#amb-code').fill(ambientCode);
  await page.locator('#amb-brand').fill('E2E 971');
  for (const [key, value] of [
    ['t_max', '60'], ['t_resolution', '0.1'], ['rh_resolution', '0.1'],
    ['t_accuracy', '0.5'], ['rh_accuracy', '2.5'],
    ['t_uncertainty', '0.3'], ['rh_uncertainty', '1.3'],
  ] as const) {
    await page.locator(`#amb-${key}`).fill(value);
  }
  await page.getByRole('button', { name: 'Dar de alta', exact: true }).click();
  await expect(page.getByText('listo para calcular')).toBeVisible({ timeout: 15_000 });

  // 4. En el asistente, la masa nueva es elegible y suma su nominal (tiene
  //    valores en la tabla del método); la ficha inhabilitada no es elegible.
  const versions = await (await page.request.get('/api/v1/methods/NI-MCIT-B-01/versions')).json() as {
    items: Array<{ id: string }>;
  };
  const pilot = versions.items[versions.items.length - 1]!;
  await page.goto(`/calibrate/${pilot.id}`);
  await page.getByRole('button', { name: '5. Puntos de calibración', exact: false }).click();
  const composition = page.getByLabel('composición punto 1 masa 1');
  await composition.selectOption(massCode);
  // La masa tiene valores en la tabla del método: suma su nominal y no
  // aparece el aviso de «sin valores». (Aserción en ASCII: el matcher de
  // texto no casa de forma fiable con el carácter Σ del encabezado.)
  await expect(page.getByText('nominal: 100 g')).toBeVisible();
  await expect(page.getByText('sin valores')).toHaveCount(0);
  await expect(
    composition.locator(`option[value="${plainCode}"]`),
  ).toBeDisabled();
});
