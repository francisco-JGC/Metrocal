# Remediación de seguridad — fase 4

**Fecha:** 23 de diciembre de 2026 · Punto de partida: `SECURITY_AUDIT.md`.

## Resuelto en esta fase

| Hallazgo | Remediación | Regresión |
|---|---|---|
| Sesiones no revocables | Tabla `revoked_session` (hash de la ficha + expiración); el logout revoca en servidor; `Identify` rechaza fichas revocadas; purga automática de caducadas | `TestRevokedTokenIsRejected` |
| Monaco desde CDN (jsDelivr) en tiempo de ejecución | **Auto-alojado**: núcleo del editor empaquetado localmente con su worker (sin dependencia de internet; además 9 MB menos al excluir los servicios TS/JSON/CSS) | E2E escenario 1 (editor visible y operativo) |
| DOMPurify vulnerable embebido en Monaco | Alias de Vite fuerza `dompurify@3.5.2` en el bundle (verificado por construcción; los `overrides` de npm no aplican en este workspace — bug conocido, documentado) | build + E2E |
| `tinypool` crítico (herramienta de pruebas) | `vitest` actualizado; ya no aparece en `npm audit` | 14 pruebas unitarias web |
| `katex` vulnerable | dependencia directa subida a `^0.19.1` | prueba del editor (KaTeX) |
| Cadena de auditoría sin estrategia de verificación | `GET /v1/audit/verify` recomputa toda la cadena (enlaces + hashes); **canonicalización JSON en escritura y verificación** (los structs anidados serializaban en orden de campos y rompían la reproducibilidad) | eventos nuevos verifican 0 roturas; prueba de concurrencia 12/0 |
| El smoke test insertaba eventos con hash arbitrario | Ahora comprueba la inmutabilidad contra filas existentes, sin insertar | humo 10/10 |

## Exploitabilidad evaluada

- **DOMPurify/Monaco**: el contenido que Monaco llega a sanear procede del
  catálogo del motor (confiable); las fórmulas se muestran como texto, no
  HTML. Exploitabilidad baja incluso antes del arreglo; corregido igualmente.
- **tinypool**: solo proceso de pruebas del desarrollador; nunca llega al
  navegador ni al servidor.

## Abierto (documentado, no bloqueante del piloto)

1. `glob`/`minimatch` moderados en herramientas de desarrollo (los overrides
   de npm no aplican en este workspace; plan: subir las herramientas que los
   arrastran en la siguiente iteración).
2. Go stdlib: avisos corregidos en Go 1.26 (pendiente subir el toolchain).
3. Anclaje externo de la cadena de auditoría (protección frente a
   superusuario de la base).
4. Los certificados preliminares siguen protegidos: `official=false` forzado
   por CHECK en base; no existe ninguna ruta que lo cambie.
