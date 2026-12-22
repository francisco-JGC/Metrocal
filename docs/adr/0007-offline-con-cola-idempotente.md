# ADR 0007 — Offline con IndexedDB y cola idempotente

- **Estado:** Aceptada
- **Fecha:** 2026-12-22

## Contexto

Los técnicos capturan mediciones en planta, con conectividad intermitente.
Perder una medición o duplicarla son fallos igual de graves: la primera
obliga a repetir la calibración, la segunda contamina el cálculo.

## Decisión

Almacenamiento local en IndexedDB con dos almacenes (`outbox` y `drafts`) y
una cola de operaciones con tres propiedades:

1. **Identificador propio por operación** (UUID), que viaja como
   `Idempotency-Key`. Encolar dos veces la misma operación no la duplica ni
   sobrescribe el contenido original.
2. **Orden FIFO** por fecha de creación: una corrección no puede llegar antes
   que el dato que corrige.
3. **Los conflictos no se reintentan solos.** Un `409` deja la operación en
   estado `conflict`, fuera de la cola de envío, hasta que el usuario decida.

## Alternativas descartadas

- **Caché HTTP del service worker para los datos:** crearía dos fuentes de
  verdad (caché y IndexedDB) y un comportamiento difícil de razonar. El
  service worker solo precachea el *app shell*.
- **Última escritura gana:** simple, y silenciosamente destructivo. Una
  medición sobrescrita sin aviso es un dato perdido sin rastro.
- **Fusión automática de conflictos:** requiere conocer la semántica de cada
  campo; en metrología esa decisión es del técnico, no del software.

## Consecuencias

**A favor:** no se pierden ni se duplican mediciones; el técnico ve siempre
cuántas operaciones faltan por sincronizar.

**En contra:** los conflictos requieren intervención manual, y la interfaz de
resolución es trabajo adicional (fase 5).

**Limitación declarada:** el comportamiento offline está probado con
`fake-indexeddb` en Vitest, **no todavía en navegadores móviles reales**.
Safari iOS desaloja IndexedDB tras siete días de inactividad. Hasta completar
la matriz de dispositivos no se debe prometer una capacidad offline concreta.
