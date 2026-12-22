# Requisitos

Derivados del enunciado del proyecto. Los marcados como **por confirmar**
necesitan validación de Metrocal antes de implementarse.

## 1. Requisitos funcionales

### RF-01 · Gestión de acceso
Autenticación segura, usuarios, papeles y permisos con mínimo privilegio.
Segregación de funciones: quien edita no aprueba; quien ejecuta no aprueba su
propio resultado.

### RF-02 · Catálogo comercial y técnico
Clientes, instrumentos, patrones metrológicos, certificados de patrón y
control de vigencias.

### RF-03 · Órdenes de trabajo
Creación, asignación de técnicos y seguimiento de estado.

### RF-04 · Métodos de calibración configurables
Un usuario autorizado configura un método completo desde la interfaz, **sin
modificar código**: variables, tipos, unidades, formularios, secciones, tablas
de captura, campos repetibles, fórmulas, condiciones, validaciones,
constantes, tablas de referencia, reglas de incertidumbre, orden de
procesamiento, perfil de certificado y casos de prueba.

### RF-05 · Editor de fórmulas
Autocompletado, catálogo de variables y funciones, resaltado de sintaxis,
validación inmediata, representación matemática (KaTeX), vista de
dependencias (React Flow), ejecuciones de prueba, visualización de valores
intermedios y comparación entre versiones.

**No se puede publicar un método inválido o con referencias sin resolver.**

### RF-06 · Versionamiento de métodos
Estados: borrador, en validación, en revisión, aprobado, vigente, retirado.
Las versiones aprobadas son inmutables. Modificar un método nunca altera
certificados históricos.

### RF-07 · Captura de mediciones
Sesiones de calibración, mediciones, condiciones ambientales y evidencias,
con captura móvil optimizada y funcionamiento sin conexión.

### RF-08 · Motor de cálculo
Evaluación determinista y reproducible de métodos versionados, con resultados,
valores intermedios, advertencias, errores y traza.

### RF-09 · Revisión y aprobación
Flujo de revisión técnica y aprobación con segregación de funciones.

### RF-10 · Certificados
Plantillas versionadas, previsualización, generación de PDF, almacenamiento
del archivo con su hash, versión de plantilla, fecha de emisión y
aprobaciones.

**No se emiten certificados oficiales mientras el método no esté validado y
aprobado por Metrocal.**

### RF-11 · Auditoría y trazabilidad
Todo resultado rastreable hasta sus datos originales. Bitácora append-only
con control de acceso, integridad y retención.

### RF-12 · Notificaciones y reportes
Avisos de vencimiento de patrones, órdenes pendientes y aprobaciones
requeridas. *(Alcance por confirmar.)*

### RF-13 · Sincronización offline
Cola persistente idempotente, detección de conflictos sin sobrescritura
silenciosa y recuperación tras interrupciones.

### RF-14 · Panel administrativo
Visión de estado de órdenes, sesiones, aprobaciones y vencimientos.

## 2. Requisitos no funcionales

### RNF-01 · Exactitud
El motor reproduce los resultados del procedimiento aprobado dentro de las
tolerancias definidas **resultado por resultado**. Una discrepancia crítica
impide la aprobación del método.

### RNF-02 · Reproducibilidad
Una ejecución histórica se puede repetir con las mismas reglas y datos
originales, obteniendo el mismo resultado binario.

### RNF-03 · Trazabilidad
Un auditor puede seleccionar un resultado y saber cómo se obtuvo **sin
revisar el código fuente**.

### RNF-04 · Seguridad
Security by design: RBAC, mínimo privilegio, cookies `HttpOnly`/`Secure`/
`SameSite`, CSRF, XSS, inyección SQL, límite de tasa, CORS restrictivo,
gestión de secretos, cifrado en tránsito, registro de eventos de seguridad.

### RNF-05 · Disponibilidad y degradación
Un fallo del motor no debe impedir la captura de mediciones. Las sondas
distinguen vida de disponibilidad.

### RNF-06 · Rendimiento
Objetivos (p50, p95, p99) **por definir con carga representativa medida**. No
se declaran objetivos alcanzados sin evidencia.

### RNF-07 · Accesibilidad
Interfaz accesible: objetivos táctiles de al menos 44 px, contraste
suficiente, navegación por teclado, respeto de `prefers-reduced-motion`,
verificación automática con axe.

### RNF-08 · Compatibilidad móvil
Android (Chrome, Samsung Internet, Firefox) e iOS (Safari), en teléfono y
tableta. **Matriz de verificación pendiente de ejecutar.**

### RNF-09 · Mantenibilidad
Límites arquitectónicos verificados automáticamente; sin lógica duplicada
entre Go, Rust y React; documentación actualizada en el mismo cambio que el
código.

### RNF-10 · Internacionalización
Interfaz inicialmente en español, preparada para traducción sin complejidad
innecesaria.

### RNF-11 · Confidencialidad de la evidencia
Los documentos originales de Metrocal no se versionan ni se transfieren a
servicios externos. Los datos de clientes se anonimizan en los análisis.

## 3. Restricciones

| Restricción | Origen |
|-------------|--------|
| Stack tecnológico fijo | Decisión del proyecto |
| Monolito modular, no microservicios | Decisión del proyecto |
| Sin Kubernetes, Kafka, Redis ni Elasticsearch sin necesidad demostrada | Decisión del proyecto |
| El motor no se expone a Internet | Seguridad |
| El motor no accede a la base de datos empresarial | Reproducibilidad |
| Python fuera del entorno de producción | Decisión del proyecto |
| Implementación por fases; piloto NI-MCIT-B-01 | Decisión del proyecto |

## 4. Supuestos por confirmar

1. Papeles y matriz de permisos definitiva.
2. Período de retención de la bitácora de auditoría (supuesto: 5 años).
3. Modelo de incertidumbre: ¿fórmulas o primitivas del motor?
4. Estructura de las tablas de referencia por método.
5. Reglas de vencimiento y alerta de patrones.
6. Número de niveles del flujo de aprobación.
7. Volumen esperado: calibraciones por día, mediciones por sesión, usuarios
   concurrentes. Necesario para fijar objetivos de rendimiento.
8. Requisitos de acreditación aplicables (p. ej. ISO/IEC 17025) y su impacto
   en el contenido de los certificados.
