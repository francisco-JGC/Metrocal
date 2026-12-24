# Registro de discrepancias metrológicas

Toda diferencia detectada entre el procedimiento documentado de Metrocal y la
implementación real en las hojas de cálculo se registra aquí.

**Regla:** no se corrige ninguna discrepancia en silencio. Cada entrada
requiere una resolución aprobada por el responsable metrológico antes de
implementarse en el motor.

## Formato de cada entrada

```markdown
### D-NNNN — Título breve

- **Método:** código del método
- **Detectada en:** hoja / celda / documento
- **Fecha de detección:** AAAA-MM-DD
- **Procedimiento documentado dice:** …
- **La hoja de cálculo hace:** …
- **Impacto:** qué resultados cambia y en qué magnitud
- **Estado:** abierta | en análisis | resuelta | aceptada como está
- **Resolución aprobada por:** nombre y fecha
- **Implementación:** versión del método donde se aplica
```

## Discrepancias registradas

### NI-MCIT-B-01

La fase 1 registró **8 hallazgos** sobre el método piloto, con identificadores
D-0001 a D-0008. El detalle vive en
`docs/metrology/NI-MCIT-B-01/INCONSISTENCIES.md`, que **no se versiona**
porque contiene información confidencial de Metrocal.

Resumen sin detalle técnico:

| ID | Asunto | Estado |
|----|--------|--------|
| D-0001 | Error almacenado en caché en la hoja de incertidumbre | abierta |
| D-0002 | Cuatro mecanismos distintos de conversión de masa | abierta |
| D-0003 | Una variante de certificado publica la incertidumbre desde otra celda | abierta |
| D-0004 | Uso masivo de `IFERROR`: enmascara cuatro estados distintos | abierta |
| D-0005 | Función volátil en la fecha del certificado | abierta, con solución |
| D-0006 | Tabla de referencia sin hoja determinable | **bloqueante** |
| D-0007 | Búsquedas aproximadas sin acceso a los valores de la tabla | abierta |
| D-0008 | 1 092 celdas que solo reflejan otra celda | informativa |
| D-0009 | Servicio sin prueba de excentricidad: Excel certifica omitiendo la contribución; el motor falla ruidosamente | abierta |
| D-0010 | Hojas lb&kg/kg&lb: la columna U impresa del punto 0 lee la U del punto 1 (L31→X22); +ONA_kg sí alinea (L31→X21) | abierta |
| D-0011 | Tabla en la segunda unidad: el ERP imprime la U convertida sin el piso de la CMC; nuestro borrador la eleva igual que la principal | abierta |

Ninguna se ha corregido. Las 29 preguntas asociadas están en
`docs/metrology/NI-MCIT-B-01/METROLOGICAL_QUESTIONS.md`.
