# Decisiones arquitectónicas (ADR)

Cada decisión con alternativas reales se registra aquí. Un ADR explica el
contexto, la decisión, las alternativas descartadas y las consecuencias
aceptadas —incluidas las negativas.

Un ADR aprobado no se edita: si la decisión cambia, se escribe uno nuevo que
lo sustituye.

| ADR | Título | Estado |
|-----|--------|--------|
| [0001](0001-monorepositorio.md) | Monorepositorio con cuatro tecnologías | Aceptada |
| [0002](0002-motor-separado-en-rust.md) | Motor de cálculo como servicio separado en Rust | Aceptada |
| [0003](0003-dsl-propio-restringido.md) | DSL propio restringido en lugar de un evaluador existente | Aceptada |
| [0004](0004-binary64-y-politicas-explicitas.md) | IEEE 754 binary64 con políticas de redondeo explícitas | Aceptada |
| [0005](0005-motor-sin-acceso-a-datos.md) | El motor no accede a la base de datos | Aceptada |
| [0006](0006-hexagonal-verificada.md) | Arquitectura hexagonal verificada con pruebas | Aceptada |
| [0007](0007-offline-con-cola-idempotente.md) | Offline con IndexedDB y cola idempotente | Aceptada |
| [0008](0008-auditoria-append-only.md) | Auditoría append-only con encadenamiento por hash | Aceptada |
| [0009](0009-almacenamiento-de-objetos.md) | Almacenamiento de objetos: decisión aplazada | Propuesta |
| [0010](0010-versiones-de-herramientas-frontend.md) | TypeScript 5.9 y oxlint en el frontend | Aceptada |
| [0011](0011-ubicacion-de-herramientas-python.md) | Herramientas de Python fuera de `packages/` | Aceptada |
| [0012](0012-vocabulario-del-dsl-en-espanol.md) | El vocabulario del DSL va en español | Aceptada |
| [0013](0013-identidad-de-variables-por-bloque.md) | La identidad de una variable incluye su bloque | Aceptada |
| [0014](0014-plantillas-por-extraccion.md) | Plantillas de subproceso por extracción, nunca por invención | Aceptada |
