# Seguridad

Security by design. La seguridad no es una fase posterior: cada módulo se
diseña con su modelo de amenazas antes de implementarse.

## 1. Qué protegemos

| Activo | Por qué importa |
|--------|-----------------|
| Certificados de calibración | tienen valor legal y comercial |
| Mediciones originales | sin ellas no hay trazabilidad reconstruible |
| Definiciones de métodos | contienen el conocimiento técnico de Metrocal |
| Datos de clientes | información comercial confidencial |
| Bitácora de auditoría | es la prueba de qué ocurrió y quién lo hizo |

## 2. Autenticación

- Sesión en **cookie `HttpOnly`, `Secure`, `SameSite`**, firmada por el
  servidor. El frontend nunca lee ni almacena el token.
- **Prohibido** guardar credenciales o tokens de sesión en `localStorage` o
  `sessionStorage`: son accesibles desde cualquier script de la página.
- Contraseñas con Argon2id, parámetros de coste revisables.
- `SESSION_SIGNING_KEY` de al menos 32 caracteres. **El servicio no arranca
  sin ella** (verificado en `config_test.go`).

## 3. Autorización

RBAC con principio de mínimo privilegio. Permisos por acción y recurso, no
por pantalla.

### Segregación de funciones

| Regla | Motivo |
|-------|--------|
| Quien **edita** un método no puede **aprobarlo** | evita que un cambio no revisado llegue a producción |
| Quien **ejecuta** una calibración no puede **aprobar** su propio certificado | control cruzado obligatorio en metrología |
| La emisión definitiva de certificados **exige conexión** y validación de permisos en el servidor | el dispositivo del técnico no es una frontera de confianza |

Estas reglas se verifican con pruebas de autorización específicas, no solo
ocultando botones en la interfaz.

## 4. Protecciones del transporte

| Amenaza | Control | Dónde |
|---------|---------|-------|
| CSRF | cookie `SameSite` + cabecera `X-CSRF-Token` en mutaciones | API |
| XSS | React escapa por omisión; CSP restrictiva; sin `dangerouslySetInnerHTML` | web + API |
| Inyección SQL | consultas parametrizadas generadas por sqlc; concatenación prohibida | API |
| Clickjacking | `X-Frame-Options: DENY`, `frame-ancestors 'none'` | API + gateway |
| Sniffing de tipo | `X-Content-Type-Options: nosniff` | API + gateway |
| Fuga por referente | `Referrer-Policy: no-referrer` | API + gateway |
| CORS permisivo | lista explícita de orígenes; **comodín rechazado en producción** | API |
| Fuerza bruta | límite de tasa por IP; límite severo en autenticación | API + gateway |
| Inyección en logs | el `X-Correlation-ID` entrante se descarta si tiene caracteres de control | API |

Todos estos controles tienen prueba automatizada en
`apps/api/internal/platform/httpx/middleware_test.go`.

## 5. El motor de cálculo

| Control | Implementación |
|---------|----------------|
| No expuesto a Internet | sin `ports` en `compose.yaml`; solo red interna |
| Autenticación | token compartido de 32+ caracteres en `Authorization: Bearer` |
| Comparación del token | en tiempo constante, para no filtrar información por temporización |
| Arranque seguro | el servicio **no arranca** sin `ENGINE_INTERNAL_TOKEN` válido |
| Sin ejecución de código | el DSL no tiene `eval`; el lexer rechaza `$`, `;`, `@`, `=` |
| Límites de recursos | profundidad, nodos, pasos, tamaño del cuerpo y tiempo de espera |
| Sin acceso a datos | el motor no habla con PostgreSQL |
| Contenedor | solo lectura, `no-new-privileges`, usuario sin privilegios |

## 6. Gestión de secretos

- Secretos por variables de entorno; nunca en el repositorio.
- `.env` está en `.gitignore`; `.env.example` contiene **marcadores**, no
  valores reales.
- `make env` genera secretos aleatorios con `openssl rand`.
- La integración continua ejecuta Gitleaks en cada cambio.
- Rotación de secretos: procedimiento pendiente de la fase de despliegue.

**Ningún secreto de este repositorio debe reutilizarse en producción.** Los
valores generados por `make env` son para desarrollo local.

## 7. Registros y telemetría

Nunca se registran: contraseñas, tokens, cookies, cabeceras de autorización,
cuerpos de solicitud, cadenas de consulta ni datos personales innecesarios.

El colector de OpenTelemetry elimina de forma defensiva los atributos
sensibles (`authorization`, `cookie`, `set-cookie`, parámetros de sentencias,
correo del usuario): no se confía únicamente en la disciplina de cada
servicio.

## 8. Documentos y evidencias

- Acceso a evidencias y certificados controlado por rol y por pertenencia al
  recurso.
- Los PDF emitidos se almacenan con su hash; una descarga posterior se puede
  verificar contra él.
- Las URL de descarga son temporales y firmadas; no hay enlaces permanentes
  adivinables.

## 9. Datos en el dispositivo móvil

Ver [`../architecture/OFFLINE_SYNC.md`](../architecture/OFFLINE_SYNC.md).

Resumen: solo se almacenan mediciones y borradores, nunca credenciales; los
datos se purgan al cerrar sesión; no se promete ninguna capacidad offline que
no se haya probado en los navegadores móviles objetivo.

## 10. Cadena de suministro

| Control | Herramienta | Frecuencia |
|---------|-------------|------------|
| Vulnerabilidades en Node | `npm audit --audit-level=high` | cada cambio y semanalmente |
| Vulnerabilidades en Rust | `cargo audit --deny warnings` | cada cambio y semanalmente |
| Vulnerabilidades en Go | `govulncheck` | cada cambio y semanalmente |
| Secretos filtrados | Gitleaks | cada cambio |
| Análisis estático | CodeQL (TypeScript y Go) | cada cambio |

Las versiones se fijan con archivos de bloqueo (`package-lock.json`,
`Cargo.lock`, `go.sum`, `uv.lock`), todos versionados.

## 11. Limitaciones conocidas

Declaradas de forma explícita porque ocultarlas sería peor que tenerlas:

1. **No hay autenticación implementada todavía.** La infraestructura
   (validación de configuración, cabeceras, CSRF, límites) está lista; el
   módulo de identidad llega en la fase 4.
2. **La inmutabilidad de la auditoría no resiste a un superusuario de base de
   datos** con tiempo suficiente. Ver `DATABASE.md`, sección 4.
3. **TLS no está configurado** en el entorno local; la terminación se define
   en la fase de despliegue.
4. **No se ha hecho una prueba de penetración.** Los controles están
   implementados y probados unitariamente, lo que no equivale a una
   evaluación ofensiva.
5. El almacenamiento de objetos de desarrollo es un doble de pruebas sin
   autenticación. Ver `docs/adr/0009-almacenamiento-de-objetos.md`.

## 12. Reporte de problemas

Un problema de seguridad no se abre como incidencia pública. Se comunica
directamente al responsable técnico de Metrocal.
