import 'vitest';
import type { TestingLibraryMatchers } from '@testing-library/jest-dom/matchers';
import type { AxeMatchers } from 'vitest-axe/matchers';

/**
 * Registra en el tipado de Vitest los matchers de jest-dom y de accesibilidad
 * (vitest-axe). Sin esta augmentacion, `toBeInTheDocument` y
 * `toHaveNoViolations` existen en tiempo de ejecucion pero no en tipos.
 */
declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Matchers<T = unknown> extends TestingLibraryMatchers<unknown, T>, AxeMatchers {}
}
