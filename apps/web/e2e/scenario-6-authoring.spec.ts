import { expect, test } from '@playwright/test';
import { storageStateFor } from './helpers';

test.use({ storageState: storageStateFor('metrologo') });

/**
 * Escenario 6 — Autoría sin fórmulas: parámetros y tablas se editan como
 * datos, un subproceso se guarda como plantilla (ADR 0014) y la plantilla se
 * aplica a un método nuevo, todo desde la web y sin escribir DSL.
 */
test('parámetros, datos y plantillas: autoría sin fórmulas', async ({ page }) => {
  await page.goto('/');
  const suffix = Date.now().toString().slice(-6);

  // Método de origen con un bloque, un resultado y una constante.
  const method = await (await page.request.post('/api/v1/methods', {
    data: { code: `DEMO-E2E-${suffix}`, name: `Autoría E2E ${suffix}`, description: 'sintético' },
  })).json() as { id: string };
  const version = await (await page.request.post('/api/v1/versions', {
    data: { method_id: method.id, label: 'e2e-v1', notes: 'autoría sin fórmulas' },
  })).json() as { id: string };
  await page.request.put(`/api/v1/versions/${version.id}/blocks`, {
    data: { name: 'medidas', min_rows: 1 },
  });
  await page.request.put(`/api/v1/versions/${version.id}/variables`, {
    data: { key: 'valor', role: 'input', data_type: 'number', required: false,
      pending_approval: true, display_order: 0, block_name: 'medidas' },
  });
  await page.request.put(`/api/v1/versions/${version.id}/variables`, {
    data: { key: 'factor', role: 'constant', data_type: 'number', constant_value: 2.5,
      required: false, pending_approval: true, display_order: 1 },
  });
  await page.request.put(`/api/v1/versions/${version.id}/variables`, {
    data: { key: 'media', role: 'result', data_type: 'number',
      formula: 'promedio(medidas__valor) * factor', required: false,
      pending_approval: true, display_order: 2 },
  });

  // 1. Parámetros: la constante se edita como dato, sin fórmulas a la vista.
  await page.goto(`/parameters/${version.id}`);
  const factorInput = page.getByLabel('valor de factor');
  await expect(factorInput).toHaveValue('2.5');
  await factorInput.fill('3.5');
  await page.getByRole('button', { name: 'Guardar' }).first().click();
  await expect(page.getByText('guardado').first()).toBeVisible();

  // 2. Datos del método: crear una tabla, llenarla y guardarla con versión.
  await page.goto(`/tables/${version.id}`);
  await page.getByLabel('Nueva tabla').fill(`tbl_demo_${suffix}`);
  await page.getByLabel('Columnas').fill('2');
  await page.getByRole('button', { name: 'Crear tabla' }).click();
  await expect(page.getByLabel('Tabla', { exact: true })).toHaveValue(`tbl_demo_${suffix}`, { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Añadir fila' })).toBeVisible();
  await page.getByRole('button', { name: 'Añadir fila' }).click();
  await page.getByLabel('fila 1 columna 1').fill('100');
  await page.getByLabel('fila 1 columna 2').fill('acero');
  await page.getByLabel('Versión de los datos').fill('v2-e2e');
  await page.getByRole('button', { name: 'Guardar tabla' }).click();
  await expect(page.getByText('guardada').first()).toBeVisible({ timeout: 15_000 });

  // La tabla persiste con sus valores tras recargar.
  await page.reload();
  await page.getByLabel('Tabla', { exact: true }).selectOption(`tbl_demo_${suffix}`);
  await expect(page.getByLabel('fila 1 columna 1')).toHaveValue('100', { timeout: 15_000 });
  await expect(page.getByLabel('fila 1 columna 2')).toHaveValue('acero');

  // 3. Guardar el subproceso como plantilla desde la vista comprensible.
  await page.goto(`/subprocess/${version.id}`);
  await page.getByText('Presupuesto de incertidumbre por punto').first().click();
  await page.getByRole('button', { name: 'Guardar como plantilla' }).click();
  await page.getByLabel('Nombre de la plantilla (minúsculas y guiones)').fill(`pieza-e2e-${suffix}`);
  await page.getByRole('button', { name: 'Guardar plantilla' }).click();
  await expect(page.getByText('Plantilla guardada en la biblioteca.')).toBeVisible({
    timeout: 15_000,
  });

  // La biblioteca la lista con su origen.
  await page.goto('/templates');
  await expect(page.getByText(`pieza-e2e-${suffix}`).first()).toBeVisible();
  await expect(page.getByText(`DEMO-E2E-${suffix} · e2e-v1`).first()).toBeVisible();

  // 4. Aplicarla a un método nuevo: nace sin escribir ni una fórmula.
  const target = await (await page.request.post('/api/v1/methods', {
    data: { code: `DEMO-E2F-${suffix}`, name: `Destino E2E ${suffix}`, description: 'sintético' },
  })).json() as { id: string };
  const targetVersion = await (await page.request.post('/api/v1/versions', {
    data: { method_id: target.id, label: 'e2e-v1', notes: 'desde plantilla' },
  })).json() as { id: string };

  await page.goto(`/versions/${targetVersion.id}`);
  await page.locator('details', { hasText: 'Configuración avanzada' })
    .evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await page.getByLabel('Añadir desde plantilla').selectOption({
    label: `Presupuesto de incertidumbre por punto (DEMO-E2E-${suffix} · e2e-v1)`,
  });
  await page.getByRole('button', { name: 'Aplicar plantilla' }).click();
  await expect(page.getByText(/Insertado: 3 variables, 1 bloques/).first()).toBeVisible({
    timeout: 15_000,
  });

  // Lo aplicado compila en el motor: la validación de la versión pasa.
  await page.getByRole('button', { name: 'Validar en el motor' }).click();
  await expect(page.getByText(/válida|ok/i).first()).toBeVisible({ timeout: 30_000 });
});
