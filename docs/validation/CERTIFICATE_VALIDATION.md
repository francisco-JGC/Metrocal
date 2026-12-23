# Validación de certificados — fase 3

**Fecha:** 23 de diciembre de 2026

## Los cinco perfiles del original

Creados como **configuración versionada** (editable desde la web, clonada con
la versión) a partir de la matriz documentada por la ingeniería inversa:

| Perfil | Tablas | Decimales valores | Decimales U | Regla distintiva |
|---|---|---|---|---|
| `+ONA_kg` | 1 | decim+2 | decim+7 | U del primer punto desde **X21** (los demás usan la columna alineada a X22) — reproducida |
| `+ONA_lb_kg` | 2 | decim+2 | decim+7 | segunda tabla desde kU(E)!T36:Y46 (importada) |
| `+ONA_kg_lb` | 2 | decim+2 | decim+5 | el original convierte con CONVERT; aquí la segunda tabla usa T36:Y46 |
| `-ONA_lb_kg` | 2 | decim | decim+1 | variante -ONA |
| `-ONA_kg` | 1 | decim | decim+1 | tabla única |

- **`decim`** (regla de kU(E)!G4: nº de decimales de la resolución d) se
  calcula en el renderizador y alimenta los decimales dinámicos. Solo
  presentación: el valor persistido no se altera jamás.
- La marca **BORRADOR — RESULTADOS NO VALIDADOS / SIN VALIDEZ OFICIAL COMO
  CERTIFICADO DE CALIBRACIÓN** la impone el renderizador en todo documento y
  no es configurable (verificado por E2E; la base además fuerza
  `official=false`).
- El PDF se genera en el servidor (Chromium interno), se persiste con su
  SHA-256 y se descarga autenticado; el hash descargado coincide con el
  registrado (verificado).
- El contenido procede EXACTAMENTE de la ejecución seleccionada (bloques
  vinculados a variables de la ejecución persistida); verificado comparando
  los valores de la tabla por punto del PDF contra la ejecución.

## Pendiente (sin inventar información)

- **Campos administrativos** (número de certificado, cliente, dirección,
  marca/modelo/serie del instrumento): el original los toma de `General`/`BD
  Clientes`; la plataforma aún no tiene ese modelo administrativo. El bloque
  `session_info` imprime lo que la sesión captura (referencia, instrumento,
  técnico); el resto queda explícitamente pendiente.
- **Paginación** de los perfiles largos (hoy fluye en una o más páginas A4
  según contenido, sin reglas de salto configurables).
- Etiqueta (`Etiqueta` del libro) no incorporada.
