# Sincronización offline

Los técnicos capturan mediciones en planta, con conectividad intermitente o
inexistente. La captura no puede depender de la red; la **emisión de
certificados, sí**.

## 1. Qué funciona sin conexión y qué no

| Operación | Sin conexión |
|-----------|--------------|
| Abrir la aplicación instalada | Sí (app shell en caché) |
| Capturar mediciones y guardarlas | Sí (IndexedDB) |
| Ver borradores anteriores | Sí |
| Adjuntar fotografías | Sí (se encolan) |
| Ejecutar el cálculo definitivo | **No**: lo hace el motor en el servidor |
| Revisar y aprobar resultados | **No** |
| Emitir un certificado | **No**: exige conexión y validación de permisos en el servidor |

> **No se promete ninguna capacidad offline que no se haya probado en los
> navegadores móviles objetivo.** La matriz de pruebas de la sección 8 está
> pendiente de ejecución; hasta entonces, el comportamiento offline descrito
> aquí es el **diseño**, no una capacidad verificada en dispositivos reales.

## 2. Almacenamiento local

Base `metrocal-offline` (IndexedDB), versión 1:

| Almacén | Clave | Contenido |
|---------|-------|-----------|
| `outbox` | `operationId` | operaciones pendientes de enviar |
| `drafts` | `draftId` | formularios en curso |

### Qué NO se almacena nunca

- Credenciales, tokens de sesión o claves.
- Datos personales que no sean imprescindibles para la captura.
- Certificados emitidos.

La sesión viaja en una cookie `HttpOnly`: el código de la aplicación no puede
leerla y, por tanto, no puede guardarla por error.

### Purga

`purgeLocalData()` borra `outbox` y `drafts`. Se invoca al cerrar sesión. Los
borradores sin enviar caducan a los 90 días.

## 3. Cola de operaciones

Cada operación pendiente lleva:

```ts
{
  operationId: string;   // UUID v4, clave de idempotencia en el servidor
  resourcePath: string;  // p. ej. /v1/sessions/{id}/measurements
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  payload: unknown;
  baseVersion: number | null;  // versión remota conocida (control optimista)
  status: 'pending' | 'in_flight' | 'failed' | 'conflict';
  attempts: number;
  nextAttemptAt: number;
  createdAt: number;
  updatedAt: number;
  lastError: string | null;
}
```

### Idempotencia

`enqueue()` es idempotente respecto de `operationId`: encolar dos veces la
misma operación no duplica el envío **ni sobrescribe el contenido original**.
El servidor recibe la misma clave en la cabecera `Idempotency-Key` y devuelve
el resultado de la primera ejecución.

Es la garantía que permite reintentar sin crear mediciones duplicadas cuando
la respuesta se pierde pero el servidor sí procesó la solicitud.

### Orden

Las operaciones se envían en orden de creación (FIFO). Mantener el orden
importa: una corrección de medición no puede llegar antes que la medición que
corrige.

### Reintentos

Retroceso exponencial acotado: 5 s, 10 s, 20 s, 40 s… **máximo 10 minutos**.

Solo se reintentan los errores recuperables (408, 429, 5xx y fallos de red).
Un 400 o un 403 no se reintentan: el problema no se resuelve repitiendo.

## 4. Conflictos

> **Nunca se sobrescribe silenciosamente una medición.**

Cuando el servidor detecta que `baseVersion` no coincide con la versión actual
del registro, responde `409 Conflict` con ambas versiones. La operación pasa a
estado `conflict` y:

- **no se reintenta automáticamente**;
- se muestra al usuario de forma destacada (contador en la barra superior);
- la resolución es una decisión explícita: conservar lo local, conservar lo
  remoto o fusionar campo a campo.

El estado `conflict` está excluido de `dueOperations()`, verificado por la
prueba `no reintenta automaticamente una operacion en conflicto`.

## 5. Indicadores en la interfaz

El técnico debe saber **siempre** si sus datos llegaron al servidor:

| Indicador | Significado |
|-----------|-------------|
| En línea / Sin conexión | estado de red del navegador |
| *N* operaciones pendientes | hay datos sin confirmar en el servidor |
| *N* conflictos requieren revisión | hay decisiones pendientes del usuario |

`navigator.onLine` solo indica que existe una interfaz de red, no que la API
sea alcanzable. La confirmación real proviene de la sonda de disponibilidad.

## 6. Service worker

- Estrategia: `registerType: 'prompt'`. Una versión nueva **no** se activa
  sola: se avisa al usuario. Cambiar de versión a media captura podría perder
  datos del formulario.
- Se precachea el *app shell* (HTML, JS, CSS, iconos).
- **No se cachean respuestas de datos.** Los datos se gestionan de forma
  explícita en IndexedDB; un caché HTTP paralelo produciría dos fuentes de
  verdad.
- `index.html` y `sw.js` se sirven con `no-cache` desde Nginx, para que un
  despliegue nuevo llegue a los dispositivos ya instalados.

## 7. Captura móvil

| Requisito | Implementación |
|-----------|----------------|
| Objetivo táctil ≥ 44 px | alturas mínimas en los componentes de campo |
| Teclado numérico | `inputMode="decimal"` y supresión de las flechas del control |
| Guardado automático | el borrador se persiste al cambiar de campo |
| Sin rebote de página | `overscroll-behavior-y: none` |
| Modo oscuro | tokens de color duales |
| Movimiento reducido | se respeta `prefers-reduced-motion` |

## 8. Matriz de pruebas en dispositivos (pendiente)

| Navegador | Versión | Instalable | IndexedDB | Cámara | Estado |
|-----------|---------|-----------|-----------|--------|--------|
| Chrome Android | ≥ 120 | — | — | — | **sin probar** |
| Safari iOS | ≥ 17 | — | — | — | **sin probar** |
| Samsung Internet | ≥ 23 | — | — | — | **sin probar** |
| Firefox Android | ≥ 120 | — | — | — | **sin probar** |

Puntos que exigen verificación real antes de prometer nada:

- Safari iOS desaloja IndexedDB tras siete días sin uso de la aplicación.
- En modo de navegación privada, IndexedDB puede no estar disponible: el
  indicador de conectividad degrada sin romperse, pero la captura no sería
  persistente.
- La cuota de almacenamiento varía por navegador y por espacio libre del
  dispositivo.

Hasta completar esta matriz, la documentación de usuario **no** debe afirmar
que la captura offline funciona en un dispositivo concreto.
