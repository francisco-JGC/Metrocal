import { z } from 'zod';

/**
 * Configuracion del cliente validada en tiempo de arranque.
 * Solo variables con prefijo VITE_ llegan al navegador; aqui NUNCA deben
 * declararse secretos, tokens ni credenciales.
 */
const envSchema = z.object({
  VITE_API_BASE_URL: z.string().url().default('http://localhost:8080'),
  VITE_APP_NAME: z.string().min(1).default('Metrocal'),
  VITE_ENABLE_PWA: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
});

const parsed = envSchema.safeParse(import.meta.env);

if (!parsed.success) {
  // Falla rapido: una configuracion invalida no debe producir un arranque silencioso.
  throw new Error(
    `Configuracion de entorno invalida:\n${JSON.stringify(z.treeifyError(parsed.error), null, 2)}`,
  );
}

export const env = parsed.data;
export type Env = typeof env;
