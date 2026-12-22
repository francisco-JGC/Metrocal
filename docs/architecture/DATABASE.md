# Base de datos

PostgreSQL 18 es la fuente de verdad de la plataforma. Modelo relacional
normalizado; `jsonb` solo donde la naturaleza configurable del dato lo
justifica.

## 1. Convenciones

| Aspecto | Decisión |
|---------|----------|
| Esquema | `metrocal` (no `public`) |
| Claves primarias | `uuid` con `gen_random_uuid()` para entidades de negocio; `bigint identity` para bitácoras |
| Marcas de tiempo | `timestamptz`, siempre en UTC |
| Nombres | `snake_case`, tablas en singular |
| Borrado | lógico (`deleted_at`) en entidades de negocio; **nunca** en bitácoras |
| Concurrencia | control optimista con columna `version` |
| Migraciones | Goose, numeradas, con `Up` y `Down` |

## 2. Migraciones

```bash
make migrate          # aplica las pendientes
make migrate-status   # estado actual
make migrate-down     # revierte la última
```

Las migraciones son **reproducibles**: aplicarlas sobre una base vacía debe
producir exactamente el mismo esquema. Una migración aplicada en producción
no se edita; se corrige con una migración nueva.

### Migraciones existentes

| Archivo | Contenido |
|---------|-----------|
| `00001_base.sql` | extensiones `pgcrypto` y `citext`, esquema `metrocal`, función `set_updated_at()` |
| `00002_auditoria.sql` | `metrocal.audit_event` append-only con encadenamiento por hash |

## 3. Acceso tipado

`sqlc` genera el acceso a datos a partir de `db/queries/*.sql` y del esquema
de `db/migrations/`. El código generado va a
`apps/api/internal/platform/postgres/db/` y **no se edita a mano**.

```bash
make sqlc
```

No se usa ORM. Las consultas son SQL explícito y siempre parametrizado: la
concatenación de cadenas en SQL está prohibida.

## 4. Auditoría append-only

> **Almacenar un registro en PostgreSQL no lo hace inmutable.** Un usuario con
> privilegios suficientes puede modificarlo. La inmutabilidad se construye con
> controles combinados y verificables.

Tres controles sobre `metrocal.audit_event`:

1. **Disparadores** que rechazan `UPDATE` y `DELETE` con
   `ERRCODE = insufficient_privilege`.
2. **Permisos**: el rol de la aplicación recibe únicamente `INSERT` y
   `SELECT`. El rol propietario del esquema no se usa en la aplicación.
3. **Encadenamiento por hash**: cada registro guarda `previous_hash` y
   `entry_hash`. Una manipulación hecha por un superusuario, saltándose los
   dos controles anteriores, rompe la cadena y es detectable.

Lo que esto **no** garantiza: un atacante con acceso de superusuario y tiempo
suficiente podría reescribir la cadena completa. La defensa frente a ese caso
es operativa (copias de seguridad fuera de línea, exportación periódica de la
cadena a un medio independiente) y queda pendiente de la fase de despliegue.

La comprobación de humo (`make smoke`) verifica que un `UPDATE` sobre la
bitácora falla.

## 5. Entidades previstas

Estas entidades están en el modelo de dominio y se implementarán en las fases
correspondientes. **No están creadas todavía.**

| Grupo | Entidades |
|-------|-----------|
| Acceso | `user`, `role`, `permission`, `user_role`, `role_permission` |
| Clientes e instrumentos | `customer`, `instrument` |
| Patrones | `standard`, `standard_certificate` |
| Trabajo | `work_order`, `work_order_assignment` |
| Métodos | `calibration_method`, `method_version`, `input_schema`, `variable`, `formula`, `calculation_step`, `reference_table_version`, `regression_case` |
| Ejecución | `calibration_session`, `measurement`, `environmental_condition`, `calculation_run`, `calculation_trace` |
| Resultados | `certificate_profile_version`, `certificate`, `approval`, `evidence` |
| Transversal | `audit_event` ✔ (creada) |

## 6. Uso de JSONB

Se admite `jsonb` únicamente en:

| Tabla | Columna | Motivo |
|-------|---------|--------|
| `audit_event` | `payload` | el contexto del evento varía por tipo de acción |
| `method_version` (futura) | `definition` | la definición del método es un documento versionado e inmutable que se envía tal cual al motor |
| `calculation_trace` (futura) | `entries` | la traza es un documento inmutable que se consulta completo |

**No** se usa `jsonb` para datos consultables de forma relacional (clientes,
instrumentos, órdenes). Convertir la base en documentos JSON eliminaría la
integridad referencial, que es justamente lo que se necesita para la
trazabilidad.

## 7. Índices y restricciones

Cada tabla declara: clave primaria, claves foráneas con la acción `ON DELETE`
explícita, restricciones `CHECK` para los invariantes del dominio, e índices
para los patrones de consulta reales (no "por si acaso").

`audit_event` tiene índices por fecha, por recurso, por actor y por
identificador de correlación (parcial, solo cuando no es nulo).

## 8. Retención y copias de seguridad

| Dato | Retención | Nota |
|------|-----------|------|
| Certificados emitidos | permanente | obligación documental |
| Trazas de cálculo | permanente mientras exista el certificado | sin traza no hay auditoría |
| Bitácora de auditoría | mínimo 5 años | a confirmar con Metrocal |
| Borradores sin enviar | 90 días | se purgan automáticamente |
| Datos locales en el dispositivo | hasta la sincronización o el cierre de sesión | ver `OFFLINE_SYNC.md` |

La estrategia concreta de copias de seguridad y restauración (frecuencia,
destino, prueba de restauración) se define en la fase de despliegue y se
registrará en `docs/DEPLOYMENT.md`. **Una copia de seguridad que no se ha
restaurado nunca no es una copia de seguridad.**

## 9. Datos sensibles

- Las contraseñas se almacenan con un algoritmo de derivación con coste
  configurable (Argon2id), nunca cifradas ni en texto claro.
- Los datos de clientes se tratan como información confidencial: acceso por
  rol y registro de cada consulta sensible en la bitácora.
- Las credenciales de conexión viajan por variables de entorno, nunca en el
  repositorio.
