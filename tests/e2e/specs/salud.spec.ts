import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Comprobación mínima de la fase 0: la aplicación carga y muestra el estado
 * real de los servicios consultando la API.
 */
test.describe('Estado del sistema', () => {
  test('la portada muestra el estado de los servicios', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: /Fase 0/i })).toBeVisible();
    await expect(page.getByText('Estado de los servicios')).toBeVisible();

    // El informe llega de la API: postgres y engine deben aparecer.
    await expect(page.getByText('postgres')).toBeVisible();
    await expect(page.getByText('engine')).toBeVisible();
  });

  test('la aviso de que no se emiten certificados oficiales es visible', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText(/no emite certificados oficiales/i)).toBeVisible();
  });

  test('la portada no tiene violaciones de accesibilidad detectables', async ({ page }) => {
    await page.goto('/');
    const resultados = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();

    expect(resultados.violations).toEqual([]);
  });
});
