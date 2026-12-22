# Observabilidad

En la fase 0 la telemetría se recoge con un colector de OpenTelemetry que
**solo imprime** lo recibido (exportador `debug`). No hay backend de
almacenamiento todavía: esa decisión se toma en la fase de despliegue.

El colector se arranca con el perfil `observability`:

```bash
docker compose --profile observability up -d otel-collector
```

Reglas:

- La telemetría nunca transporta contraseñas, tokens, cookies ni datos
  personales. El colector elimina esos atributos como medida defensiva.
- Las métricas de latencia (p50, p95, p99) se publicarán cuando exista una
  carga representativa medida; no se declaran objetivos sin evidencia.
