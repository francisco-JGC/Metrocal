# ADR 0005 — El motor no accede a la base de datos

- **Estado:** Aceptada
- **Fecha:** 2026-12-22

## Contexto

El motor necesita la definición del método, las constantes, las tablas de
referencia y los datos de los patrones. Todo eso vive en PostgreSQL.

## Decisión

El motor **no** se conecta a la base de datos. La API de Go reúne todo lo
necesario y lo envía en la solicitud, mediante un contrato explícito.

## Alternativas descartadas

- **El motor consulta PostgreSQL directamente:** evita transportar la
  definición en cada solicitud, pero ata el resultado al estado actual de la
  base. Reproducir una ejecución de hace tres años exigiría reconstruir el
  estado histórico completo de varias tablas.
- **Caché de definiciones en el motor:** introduce un estado que puede
  divergir del de la base, y con él una fuente de resultados inexplicables.

## Consecuencias

**A favor:** una ejecución es reproducible reenviando la misma solicitud; el
motor es trivial de probar (entra JSON, sale JSON) y no necesita credenciales
de base de datos.

**En contra:** las solicitudes son más grandes y la definición viaja
completa en cada cálculo. Para los tamaños esperados (miles de variables como
máximo) el coste es aceptable; el cuerpo está acotado a 2 MB. Si el volumen
lo exigiera, la optimización sería reutilizar métodos compilados por versión,
no introducir estado compartido.
