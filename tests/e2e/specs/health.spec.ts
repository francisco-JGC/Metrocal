import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Comprobación mínima de la fase 0: la aplicación carga y muestra el estado
 * real de los servicios consultando la API.
 */
test.describe('System status', () => {
  test('the home page shows the status of the services', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: /Fase 0/i })).toBeVisible();
    await expect(page.getByText('Estado de los servicios')).toBeVisible();

    // El informe llega de la API: postgres y engine deben aparecer.
    await expect(page.getByText('postgres')).toBeVisible();
    await expect(page.getByText('engine')).toBeVisible();
  });

  test('the notice about not issuing official certificates is visible', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText(/no emite certificados oficiales/i)).toBeVisible();
  });

  test('the home page has no detectable accessibility violations', async ({ page }) => {
    await page.goto('/');
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();

    expect(results.violations).toEqual([]);
  });
});
