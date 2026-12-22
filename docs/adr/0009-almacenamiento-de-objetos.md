# ADR 0009 — Almacenamiento de objetos: decisión aplazada

- **Estado:** Propuesta
- **Fecha:** 2026-12-22

## Contexto

La plataforma necesitará almacenamiento compatible con S3 para evidencias
(fotografías, documentos) y certificados en PDF. El enunciado lo prevé como
parte de la infraestructura.

Durante la fase 0 se constató que **las imágenes comunitarias de MinIO ya no
pueden descargarse de forma anónima** (`docker pull minio/minio` y
`quay.io/minio/minio` devuelven error de autorización). La opción que parecía
obvia no está disponible sin una cuenta.

## Decisión

1. Para desarrollo local se usa `adobe/s3mock`, un **doble de pruebas**
   compatible con la API de S3 que crea los *buckets* al arrancar. Está
   etiquetado como tal en `compose.yaml` y **no es almacenamiento de
   producción**.
2. La elección del almacén definitivo se **aplaza** a la fase de despliegue,
   cuando se conozca el entorno de producción (nube o instalación local) y el
   volumen esperado.

Candidatos evaluados y verificados como descargables: Garage
(`dxflrs/garage`, AGPL, ligero), SeaweedFS (`chrislusf/seaweedfs`, Apache
2.0, más piezas) y S3 gestionado del proveedor de nube.

## Alternativas descartadas por ahora

- **Fijar MinIO:** requeriría credenciales de registro para cualquiera que
  clone el repositorio, incluida la integración continua.
- **Elegir el almacén definitivo ahora:** sería decidir infraestructura sin
  conocer el entorno de destino ni el volumen, justo lo que las reglas del
  proyecto piden evitar.

## Consecuencias

**A favor:** el entorno local arranca sin credenciales externas y no se toma
una decisión de infraestructura sin información.

**En contra:** el doble de pruebas no tiene autenticación ni durabilidad
real. No debe usarse fuera de desarrollo, y así está documentado en
`SECURITY.md` como limitación conocida.

Cuando se tome la decisión definitiva, se escribirá un ADR que sustituya a
este.
