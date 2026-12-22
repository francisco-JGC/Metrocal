# Pruebas de rendimiento

> **Estado: sin implementar.** No hay todavía carga representativa ni
> objetivos acordados, y **no se declaran objetivos de rendimiento sin
> evidencia medida**.

## Qué falta antes de poder medir algo útil

1. Volumen de operación esperado, confirmado por Metrocal: calibraciones por
   día, mediciones por sesión, usuarios concurrentes, tamaño típico de un
   método.
2. Un método real con su número real de variables y fórmulas (depende de la
   fase 1).
3. Casos históricos para construir cargas realistas.

## Qué sí existe hoy

Benchmarks del núcleo del motor, en
`engine/crates/calculation-core/benches/evaluation.rs`:

```bash
make engine-bench
```

Miden compilación y ejecución de cadenas de 10, 100 y 500 variables. Sirven
para detectar regresiones entre versiones **en el mismo equipo**; sus cifras
no son objetivos de rendimiento ni son comparables entre máquinas.

## Plan previsto

| Escenario | Métrica | Estado |
|-----------|---------|--------|
| Ejecución de un método completo | p50, p95, p99 | pendiente |
| Captura concurrente de mediciones | p95, errores | pendiente |
| Sincronización de una cola de 500 operaciones | tiempo total, duplicados | pendiente |
| Generación de un certificado PDF | p95 | pendiente (fase 7) |
