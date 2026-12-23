import { request, type FullConfig } from '@playwright/test';

/**
 * Autentica una vez por rol y guarda el estado (cookie HttpOnly) para que los
 * escenarios no golpeen el límite de tasa del login, que es deliberado.
 */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const baseURL = (config.projects[0]?.use.baseURL as string) ?? 'http://localhost:8080';
  const roles = ['metrologo', 'tecnico', 'auditor'] as const;
  for (const role of roles) {
    const context = await request.newContext({ baseURL });
    let authenticated = false;
    for (let attempt = 1; attempt <= 6 && !authenticated; attempt += 1) {
      const response = await context.post('/api/v1/auth/login', {
        data: { email: `${role}@metrocal.local`, password: 'demo-metrocal-2026' },
      });
      if (response.ok()) {
        authenticated = true;
      } else if (response.status() === 503 || response.status() === 429) {
        // Limite de tasa del login (deliberado): espera creciente.
        await new Promise((resolve) => setTimeout(resolve, 5000 * attempt));
      } else {
        throw new Error(`login de ${role} fallo: ${response.status()}`);
      }
    }
    if (!authenticated) throw new Error(`login de ${role}: limite de tasa persistente`);
    await context.storageState({ path: `e2e/.auth/${role}.json` });
    await context.dispose();
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}
