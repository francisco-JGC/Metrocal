/**
 * Textos de la interfaz. La aplicacion es inicialmente monolingue (es-MX).
 *
 * La estructura es un diccionario plano por dominio para permitir migrar a una
 * libreria de i18n mas adelante sin reescribir los componentes.
 */
export const es = {
  app: {
    name: 'Metrocal',
    tagline: 'Plataforma de gestión metrológica',
    skipToContent: 'Saltar al contenido principal',
  },
  nav: {
    home: 'Inicio',
    methods: 'Métodos',
    system: 'Estado del sistema',
  },
  status: {
    ok: 'Operativo',
    degraded: 'Degradado',
    down: 'Fuera de servicio',
  },
  connectivity: {
    online: 'En línea',
    offline: 'Sin conexión',
    pendingOperations: (n: number) =>
      n === 1
        ? '1 operación pendiente de sincronizar'
        : `${n} operaciones pendientes de sincronizar`,
    conflicts: (n: number) =>
      n === 1 ? '1 conflicto requiere revisión' : `${n} conflictos requieren revisión`,
  },
  system: {
    title: 'Estado de los servicios',
    description: 'Verificación en vivo de la API, la base de datos y el motor de cálculo.',
    loading: 'Consultando el estado de los servicios…',
    unreachable: 'No fue posible contactar la API.',
  },
  home: {
    title: 'Fase 0 — Arquitectura base',
    description:
      'Entorno inicializado. Los módulos metrológicos se habilitarán conforme avancen las fases aprobadas.',
    notice:
      'Esta instalación no emite certificados oficiales: ningún método ha sido validado ni aprobado por Metrocal.',
  },
} as const;

export const t = es;
export type Translations = typeof es;
