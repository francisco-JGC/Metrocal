# Informe de rendimiento — fase 3

**Fecha:** 23 de diciembre de 2026
**Hardware:** Apple Silicon (arm64), macOS 26.5.2, Docker Desktop (límite 7.75 GiB)
**Caso:** método piloto completo (495 variables, 14 bloques, 28 tablas), 3 puntos

| Métrica | p50 | p95 | p99 |
|---|---|---|---|
| Motor Rust (solo cálculo, `duration_ms`) | 18 ms | 20 ms | 20 ms |
| API total (HTTP, incluye persistencia del run y traza) | 67 ms | 76 ms | 93 ms |
| Persistencia + transporte (API − motor) | ≈ 49 ms | — | — |

- **Concurrencia**: 10 ejecuciones simultáneas × 3 rondas → p50 = 122 ms,
  máx = 184 ms; sin errores ni bifurcaciones de auditoría.
- **PDF** (perfil +ONA_kg, Chromium en contenedor): p50 = 360 ms, máx = 427 ms.
- **Interfaz**: la consulta más pesada de la web (GET definición completa)
  p50 = 20 ms; las páginas renderizan al llegar esa respuesta.
- **Memoria** (docker stats tras la carga): motor 43 MiB, API 372 MiB,
  PDF 13 MiB, PostgreSQL 89 MiB.

Notas honestas:

- El tiempo del **cálculo matemático** (18 ms) no es la latencia que percibe
  el usuario: la ejecución completa percibida es la fila "API total" más la
  red del navegador.
- La memoria de la API incluye las cachés de conexión y crece con las trazas
  retenidas en vuelo; no se ha perfilado bajo carga sostenida.
- Mediciones de la fase 2C (7-11 ms motor) verificadas: el delta hasta 18 ms
  corresponde a las 67 variables añadidas (segunda tabla) y a la caja con
  más contenedores activos (servicio PDF).
