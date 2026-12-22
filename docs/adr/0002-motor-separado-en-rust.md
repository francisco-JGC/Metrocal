# ADR 0002 — Motor de cálculo como servicio separado en Rust

- **Estado:** Aceptada
- **Fecha:** 2026-12-22

## Contexto

El cálculo metrológico es la parte crítica del sistema. Un error no detectado
se convierte en un certificado incorrecto. La arquitectura general es un
monolito modular en Go, por lo que separar un componente necesita
justificación.

## Decisión

El motor es un proceso independiente escrito en Rust, con interfaz HTTP
interna.

## Razones concretas

1. **Garantías del lenguaje:** el sistema de tipos de Rust permite prohibir
   `unsafe`, `unwrap`, `expect` y `panic!` en el código de producción y
   hacerlo cumplir con `clippy -D warnings`. El motor no puede derribar el
   proceso ante un dato inesperado.
2. **Aislamiento de recursos:** un cálculo costoso no debe degradar la API
   que atiende la captura en campo.
3. **Versionado independiente:** cada resultado registra la versión del motor
   que lo produjo. Poder desplegar el motor sin tocar el backend simplifica
   la reproducción de ejecuciones históricas.

## Alternativas descartadas

- **Calcular dentro de Go:** elimina una frontera de red, pero pierde las
  garantías del punto 1 y mezcla el versionado del motor con el del backend.
- **Biblioteca Rust enlazada en Go vía cgo:** conserva las garantías del
  lenguaje pero pierde el aislamiento y el versionado independiente, y
  complica la compilación cruzada.

## Consecuencias

**A favor:** el núcleo matemático es auditable por separado y está protegido
frente a fallos del resto del sistema.

**En contra:** una frontera de red más, con su latencia, su autenticación y
su modo de fallo. Se mitiga con un contrato explícito, un token interno, un
tiempo de espera y una sonda de disponibilidad que la API consulta.
