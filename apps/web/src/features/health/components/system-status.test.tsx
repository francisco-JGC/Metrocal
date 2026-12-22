import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { axe } from 'vitest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SystemStatus } from './system-status';

function renderWithQuery() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <SystemStatus />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SystemStatus', () => {
  it('shows the status of every component reported by the API', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            status: 'ok',
            service: 'metrocal-api',
            version: '0.1.0',
            checks: {
              postgres: { status: 'ok', latency_ms: 2.4 },
              engine: { status: 'ok', latency_ms: 5.1 },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );

    const { container } = renderWithQuery();

    expect(await screen.findByText('postgres')).toBeInTheDocument();
    expect(screen.getByText('engine')).toBeInTheDocument();
    expect(screen.getAllByText('Operativo').length).toBeGreaterThanOrEqual(2);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('reports the failure without breaking the UI when the API is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    renderWithQuery();

    expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible contactar la API.');
  });
});
