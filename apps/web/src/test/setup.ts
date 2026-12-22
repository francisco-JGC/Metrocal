import 'fake-indexeddb/auto';
import * as jestDomMatchers from '@testing-library/jest-dom/matchers';
import * as axeMatchers from 'vitest-axe/matchers';
import { cleanup } from '@testing-library/react';
import { afterEach, expect } from 'vitest';

// Se registran explicitamente (en lugar de importar los sub-modulos de
// auto-registro) porque esos atajos aun no son compatibles con Vitest 5.
expect.extend(jestDomMatchers);
expect.extend(axeMatchers);

afterEach(() => {
  cleanup();
});
