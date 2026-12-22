# Hoja de ruta

Regla general: **no se avanza automáticamente entre fases** cuando quedan
dependencias técnicas o metrológicas sin resolver.

---

## Fase 0 — Inicialización · **COMPLETADA**

Monorepositorio, arquitectura base, contratos, seguridad inicial, control de
calidad y entorno local verificado extremo a extremo.

Entregado:

- Monorepositorio con frontend, backend, motor, contratos, herramientas de
  ingeniería inversa, infraestructura y documentación.
- Motor de cálculo con DSL funcional: lexer, parser, AST, validación
  semántica, grafo de dependencias, detección de ciclos, orden topológico
  determinista, evaluador, políticas numéricas, catálogo de funciones,
  unidades y traza auditable.
- Backend Go hexagonal con límites verificados por pruebas automáticas.
- Frontend React PWA con cola offline idempotente.
- PostgreSQL con migraciones y bitácora de auditoría append-only.
- Contratos JSON Schema y OpenAPI validados en integración continua.
- 123 pruebas automatizadas y comprobación de humo de 10 puntos.

Criterios de aceptación: ver [`FASE_0_ACEPTACION.md`](FASE_0_ACEPTACION.md).

---

## Fase 1 — Ingeniería inversa de NI-MCIT-B-01 · **BLOQUEADA**

**Bloqueo:** no se han recibido los documentos fuente. El enunciado menciona
`INSTRUCCIONES_CLAUDE.md`, `metrocal_piloto_confidencial.zip` y el archivo
Excel original autorizado; **ninguno está presente en el directorio de
trabajo**.

Inventario declarado en la documentación preliminar, pendiente de verificar:
12 hojas, 9 264 fórmulas, 102 nombres definidos, 9 tablas, 11 validaciones,
57 grupos de formato condicional y 5 variantes de certificado.

### Qué se puede hacer hoy sin los archivos

- Las herramientas ya están construidas y probadas: registro de hashes,
  verificación de integridad e inventario de fórmulas con resolución de
  referencias.

### Qué se hará al recibirlos

1. Preservar los originales en `data/raw/` y registrar su hash.
2. Inventario completo de fórmulas y nombres definidos.
3. Expansión de fórmulas compartidas.
4. Resolución de referencias entre hojas.
5. Identificación y clasificación de variables (entradas, intermedias,
   resultados, constantes).
6. AST de cada expresión y grafo de dependencias.
7. Mapa de reglas de negocio.
8. Normalización de algoritmos repetidos.
9. Matriz de trazabilidad celda → variable semántica.
10. Registro de inconsistencias en `docs/metrology/DISCREPANCIAS.md`.
11. Casos de prueba a partir de calibraciones históricas aprobadas.
12. Correspondencia entre campos de certificado y cálculos.

### Lo que no se hará

No se inventarán fórmulas ni reglas metrológicas. No se trabajará con datos
reales de clientes sin anonimizar. No se implementarán los otros doce
métodos.

---

## Fase 2 — Núcleo matemático y DSL · **BASE IMPLEMENTADA**

Lo hecho en la fase 0 cubre el núcleo genérico. Queda, en función de lo que
revele la fase 1:

- Condicional perezoso `si(...)` con soporte del evaluador.
- Tablas de referencia: búsqueda exacta, aproximada e interpolación.
- Reglas de incertidumbre, si requieren primitivas propias.
- Operaciones sobre series más allá de las agregaciones actuales.
- Aritmética decimal, si algún método la exige.
- Extensiones especializadas versionadas.

Cada una exige confirmación metrológica antes de implementarse.

---

## Fase 3 — Validación matemática y equivalencia

Depende de la fase 1. Comparación contra casos históricos aprobados,
verificando por separado entradas, intermedios, resultados, unidades,
incertidumbre, redondeos, valores formateados e información del certificado.

Tolerancias definidas resultado por resultado y aprobadas por el responsable
metrológico. Una discrepancia crítica impide la aprobación.

---

## Fase 4 — Backend empresarial y persistencia · **BASE IMPLEMENTADA**

Pendiente: módulos de identidad, clientes, instrumentos, patrones, órdenes de
trabajo, métodos, sesiones y mediciones, con su esquema, consultas sqlc,
casos de uso, autorización y contrato OpenAPI.

---

## Fase 5 — Frontend administrativo y captura móvil · **BASE IMPLEMENTADA**

Pendiente: pantallas de los módulos empresariales, formularios dinámicos,
tablas virtualizadas, escaneo de QR, captura de fotografías y **la matriz de
verificación en dispositivos reales**.

---

## Fase 6 — Configurador dinámico de métodos

Editor completo de métodos, formularios y fórmulas con Monaco, KaTeX y React
Flow. Validación inmediata contra el motor, ejecuciones de prueba y
comparación entre versiones.

---

## Fase 7 — Certificados, auditoría y aprobaciones

Plantillas versionadas, previsualización, generación de PDF con Chromium,
almacenamiento con hash, flujo de aprobación con segregación de funciones y
consulta de auditoría.

---

## Fase 8 — Ejecución paralela

La plataforma y el procedimiento original operan en paralelo sobre las mismas
calibraciones, comparando resultados hasta acumular evidencia suficiente.

---

## Fase 9 — Validación y aprobación del piloto

Aprobación técnica formal de NI-MCIT-B-01 por Metrocal. **Hasta este punto no
se emiten certificados oficiales desde la plataforma.**

---

## Fase 10 — Los otros doce métodos

Incorporación progresiva, uno a uno, reutilizando el motor genérico. Cada
método repite las fases 1, 3 y 9.

---

## Dependencias críticas abiertas

| Dependencia | Bloquea | Responsable |
|-------------|---------|-------------|
| Documentos fuente de NI-MCIT-B-01 | fases 1, 3, 8, 9 | Metrocal |
| Calibraciones históricas aprobadas y anonimizadas | fase 3 | Metrocal |
| Matriz de papeles y permisos | fase 4 | Metrocal |
| Modelo de incertidumbre | fases 2 y 3 | Metrocal |
| Volumen de operación esperado | objetivos de rendimiento | Metrocal |
| Requisitos de acreditación aplicables | fase 7 | Metrocal |
| Decisión de entorno de producción | despliegue | Metrocal |
