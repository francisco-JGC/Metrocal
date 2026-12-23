import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'demo-metrocal-2026';

/** Estado de sesión pregenerado por rol (ver global-setup). */
export function storageStateFor(role: 'metrologo' | 'tecnico' | 'auditor'): string {
  return `e2e/.auth/${role}.json`;
}

/** Inicio de sesión por el formulario real (se ejercita una sola vez). */
export async function loginByForm(page: Page, email: string): Promise<void> {
  await page.goto('/');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  // El login tiene limite de tasa deliberado: se reintenta con paciencia.
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    await page.getByRole('button', { name: 'Entrar' }).click();
    try {
      await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible({
        timeout: 8_000,
      });
      return;
    } catch {
      await page.waitForTimeout(8_000 * attempt);
    }
  }
  throw new Error('el inicio de sesion no supero el limite de tasa');
}

/** Identificador de la versión fase2c-v1 del método piloto, vía API. */
export async function pilotVersionId(page: Page): Promise<string> {
  const response = await page.request.get('/api/v1/methods/NI-MCIT-B-01/versions');
  const body = (await response.json()) as { items: Array<{ id: string; label: string }> };
  const version = body.items.find((item) => item.label === 'fase2c-v1');
  if (!version) throw new Error('no existe la versión fase2c-v1');
  return version.id;
}
