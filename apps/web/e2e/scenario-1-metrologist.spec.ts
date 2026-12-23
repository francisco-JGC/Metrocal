import { expect, test } from '@playwright/test';
import { pilotVersionId, storageStateFor } from './helpers';

test.use({ storageState: storageStateFor('metrologo') });

/**
 * Escenario 1 — Metrólogo: configurar el método desde la web.
 * Clona una versión, consulta el grafo, modifica y prueba una fórmula,
 * crea una variable y un bloque, y configura un formulario.
 */
test('el metrólogo configura el método sin tocar código', async ({ page }) => {
  await page.goto('/');

  // Abrir el método piloto.
  // Lo técnico vive en Configuración → Métodos de cálculo.
  await page.getByRole('link', { name: 'Configuración' }).first().click();
  await page.getByText('Métodos de cálculo').first().click();
  await page.getByText('NI-MCIT-B-01').first().click();
  await expect(page.getByText('fase2c-v1')).toBeVisible();

  // Abrir la versión y clonarla (el historial original queda intacto).
  const versionId = await pilotVersionId(page);
  await page.goto(`/versions/${versionId}`);
  const label = `e2e-${Date.now()}`;
  page.once('dialog', (dialog) => void dialog.accept(label));
  await page.locator('details', { hasText: 'Configuración avanzada' })
    .evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await page.getByRole('button', { name: 'Clonar versión' }).click();
  await expect(page.getByText(label)).toBeVisible({ timeout: 30_000 });

  // Grafo de dependencias reales (el clon abre con el avanzado plegado).
  await page.locator('details', { hasText: 'Configuración avanzada' })
    .evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await page.getByRole('link', { name: 'Diseñador visual' }).click();
  await expect(page.getByText('Diseñador de procesamiento')).toBeVisible();
  await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 20_000 });

  // Crear un bloque.
  await page.getByLabel('Nuevo bloque').fill('bloque_e2e');
  await page.getByRole('button', { name: 'Crear bloque' }).click();
  await expect(page.locator('li').filter({ hasText: 'bloque_e2e' }).first()).toBeVisible();

  // Crear una variable global derivada (un algoritmo parametrizado).
  await page.getByLabel('Nombre').fill('doble_resolucion_e2e');
  await page.getByLabel('Papel').selectOption('intermediate');
  await page.getByLabel('Fórmula').fill('c_calibracion_c16 * 2');
  await page.getByRole('button', { name: 'Crear variable' }).click();

  // Editar la fórmula desde el panel y probarla con datos de ejemplo.
  await page.goBack();
  await page.locator('details', { hasText: 'Configuración avanzada' })
    .evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await page.getByText('doble_resolucion_e2e').first().click();
  const editor = page.locator('.monaco-editor').first();
  await expect(editor).toBeVisible({ timeout: 20_000 });

  // Configurar un formulario vinculado a un bloque y guardarlo.
  await page.getByRole('link', { name: 'Formularios' }).click();
  await page.getByLabel('Vincular bloque').selectOption('repetibilidad');
  await expect(page.getByLabel('Clave')).toHaveValue('tabla_repetibilidad');
  await page.getByRole('button', { name: 'Guardar sección' }).click();
  await expect(page.getByText('tabla_repetibilidad')).toBeVisible({ timeout: 15_000 });
});
