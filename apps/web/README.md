# Frontend — Metrocal

Aplicación React + TypeScript (Vite) organizada **Feature First**, instalable
como PWA y optimizada para captura de mediciones en campo.

Consulte el [`README.md`](../../README.md) de la raíz para el arranque del
entorno completo, y [`docs/architecture/ARCHITECTURE.md`](../../docs/architecture/ARCHITECTURE.md)
para el diseño.

## Comandos

```bash
npm run dev          # servidor de desarrollo en :5173, con proxy a /api
npm run build        # tsc -b && vite build (genera el service worker)
npm run test         # Vitest
npm run lint         # oxlint
npm run icons        # regenera los iconos PNG de la PWA
npx tsc -b           # tipado estricto
```

## Estructura

```
src/
├── app/           composición: router y cliente de consultas
├── routes/        rutas basadas en archivos (TanStack Router)
├── features/      api/ · components/ · hooks/ por funcionalidad
├── components/    ui/ (shadcn) y layout/ compartidos
├── hooks/         hooks transversales
├── lib/           cliente HTTP, entorno validado con Zod, utilidades
├── offline/       IndexedDB y cola de sincronización idempotente
├── i18n/          textos (es-MX)
├── styles/        tokens de diseño y capas de Tailwind
└── test/          configuración de Vitest
```

## Reglas

- El **estado remoto** vive en TanStack Query y no se duplica en stores.
- **Nunca** se guardan credenciales ni tokens en `localStorage`: la sesión va
  en una cookie `HttpOnly`.
- Los conflictos de sincronización **no se resuelven sobrescribiendo**.
- Los iconos de `public/icons/` son marcadores de posición y deben
  sustituirse por los activos oficiales de Metrocal.
