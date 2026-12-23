import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const pwaEnabled = env.VITE_ENABLE_PWA !== 'false';

  return {
    plugins: [
      tanstackRouter({ target: 'react', autoCodeSplitting: true }),
      react(),
      tailwindcss(),
      VitePWA({
        disable: !pwaEnabled,
        registerType: 'prompt',
        injectRegister: null,
        manifest: {
          name: 'Metrocal — Gestión metrológica',
          short_name: 'Metrocal',
          description: 'Plataforma de gestión metrológica y captura de calibraciones en campo.',
          lang: 'es',
          dir: 'ltr',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait-primary',
          background_color: '#ffffff',
          theme_color: '#0f172a',
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            {
              src: '/icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          // Monaco auto-alojado pesa ~3-5 MB: se precachea igualmente para
          // que el editor funcione sin red.
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          cleanupOutdatedCaches: true,
          // El app shell se sirve desde cache; los datos NO se cachean aqui.
          // La sincronizacion offline se gestiona explicitamente con IndexedDB.
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [],
        },
        devOptions: { enabled: false },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, './src'),
        // Monaco declara un dompurify vulnerable; se fuerza la version
        // corregida instalada como dependencia directa (misma API).
        dompurify: path.resolve(import.meta.dirname, 'node_modules/dompurify'),
      },
    },
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': {
          target: env.VITE_API_BASE_URL || 'http://localhost:8080',
          changeOrigin: true,
        },
      },
    },
    build: {
      target: 'es2022',
      sourcemap: true,
      rollupOptions: {
        output: {
          // Editores pesados fuera del bundle inicial (Rolldown / Vite 8).
          codeSplitting: {
            groups: [
              { name: 'monaco', test: /node_modules[\\/](@monaco-editor|monaco-editor)[\\/]/ },
              { name: 'flow', test: /node_modules[\\/]@xyflow[\\/]/ },
            ],
          },
        },
      },
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      css: true,
      include: ['src/**/*.{test,spec}.{ts,tsx}'],
      coverage: {
        provider: 'v8',
        reporter: ['text', 'lcov'],
        exclude: ['src/routeTree.gen.ts', 'src/test/**', '**/*.d.ts'],
      },
    },
  };
});
