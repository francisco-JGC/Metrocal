# Matriz de trazabilidad: del formulario al certificado

**Lectura:** cada fila sigue un campo publicado en el certificado hasta
los campos del formulario de captura de los que procede. Los nombres
técnicos (`c_...`) se incluyen solo como ancla verificable; la web los
muestra con su nombre semántico. Fecha: 23 de diciembre de 2026.

| Campo del formulario | Variables de entrada | Operación matemática | Resultado intermedio | Resultado final | Campo del certificado |
|---|---|---|---|---|---|
| Patrones → «Código del patrón» (punto n) | comp_punto_n.codigo | búsqueda de mc en el catálogo por código + suma | punto_n = Σ mc de sus patrones → linealidad.masa_conv | c_ku_e_t{r} (masa de referencia, fila r) | Masa de referencia (tabla por punto) |
| Linealidad → «Indicación» y «Lectura sin carga» | linealidad.indicacion, linealidad.sin_carga | resta por fila | linealidad.indicacion_corr = indicación − sin carga | c_ku_e_u{r} | Indicación corregida (tabla por punto) |
| Linealidad + Patrones | las dos cadenas anteriores | resta | indicación corregida y masa de referencia | c_ku_e_v{r} | Error de indicación (tabla por punto) |
| Repetibilidad (5 mediciones) y todo lo anterior | repetibilidad.indicacion/sin_carga + presupuesto completo | Welch-Satterthwaite + tabla t-Student | ν_eff = u_c⁴/(u_rep⁴/ν); u_c del presupuesto | c_ku_e_w{r} ← k del punto (c_ku_e_h5X_k) | Factor k (tabla por punto) |
| Todas las etapas | TODAS las capturas: patrones, ambiente, mediciones, resolución | suma cuadrática + conversión de unidad + producto | u_c = √Σ(8 contribuciones²); contribuciones de σ_c/σ_D/σ_b/σ_conv, u_rep, u_ecc, resolución | c_ku_e_x{r} = u_c·conv·k (escalón D1 del libro conservado) | U expandida (tabla por punto) |
| Patrones (composición) | masa de referencia del punto | escalera por tramos (K6/K7/K8) | c_cmc_j = masa en g; tramo por J6/J7 | c_ku_e_y{r} ← c_cmc_m{fila} | CMC (tabla por punto) |
| Identificación → cliente, número, instrumento, técnico | sesión administrativa | copia literal de la sesión | — | sesión de calibración | Cliente / Nº provisional / Instrumento (encabezado) |
| Condiciones ambientales → 6 lecturas | c_general_i6/i7/i11/i12/i16/i17 | promedio + fórmula CIPM simplificada | promedios y fórmula de densidad del aire | c_general_i8/i13/i18 y c_ku_e_x8 | Condiciones ambientales (encabezado) |

## Verificación

La cadena completa variable a variable (con fórmulas y dependencias) está en
`semantic-catalog.json`; la coincidencia numérica de cada eslabón con el
libro original quedó verificada contra Microsoft Excel (fase 3). Desde
cualquier resultado, la traza de la ejecución en la web muestra la fórmula y
los valores sustituidos de sus dependencias.
