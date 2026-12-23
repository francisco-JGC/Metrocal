# Mapa funcional del método NI-MCIT-B-01

**Perspectiva del usuario, no del motor.** Fecha: 23 de diciembre de 2026.

## El flujo, de la toma de datos al certificado

```
IDENTIFICACIÓN          CONDICIONES            PATRONES
(técnico)               AMBIENTALES (técnico)  (catálogo + técnico)
unidad, resolución d,   T/HR/P inicial y       elige códigos del catálogo
puntos a usar, cliente  final                  por punto de calibración
      │                      │                      │
      │                      ▼                      ▼
      │                 densidad del aire      composición de masas:
      │                 ρ_aire y u(ρ_aire)     Σ masa convencional = masa
      │                      │                 de referencia del punto;
      │                      ▼                 σ_c, σ_D (del catálogo)
      │                 empuje por patrón ───► σ_b por punto
      │                 (ρ del material)       σ_conv (tabla, si ΔT≠0)
      ▼                                             │
MEDICIONES (técnico)                                │
linealidad: indicación/sin carga por punto          │
repetibilidad: 5 mediciones en un punto             │
excentricidad: centro + 4 posiciones                │
      │                                             │
      ▼                                             ▼
CÁLCULOS (sistema, en este orden)
1. indicación corregida y ERROR por punto (linealidad)
2. u_rep (desviación estándar / √n)
3. u_ecc (desviación máxima de excentricidad)
4. presupuesto por punto: 8 contribuciones → u_combinada
   (resolución ×2, u_rep, u_ecc, certificados, deriva, empuje, convección)
5. ν_eff (Welch-Satterthwaite) → factor k (2 o tabla t-Student)
6. U expandida = u_combinada × k (por fila de resultados)
7. CMC aplicable por masa (tabla por tramos)
      │
      ▼
RESULTADOS PUBLICADOS EN EL CERTIFICADO (por punto)
masa de referencia · indicación corregida · error · k · U expandida · CMC
+ identificación, cliente, condiciones ambientales, número provisional
+ SIEMPRE: «BORRADOR — RESULTADOS NO VALIDADOS»
```

## Quién aporta cada dato

| Origen | Datos |
|---|---|
| **Técnico** | unidad, resolución, puntos elegidos, condiciones ambientales, códigos de patrones por punto, todas las mediciones, identificación administrativa |
| **Catálogo de patrones** | masa nominal y convencional, U95 del certificado, deriva, densidad y u(ρ) por código |
| **Tablas del método** | tabla t-Student (k), deltaMconv (convección), coeficientes CMC |
| **Sistema** | todo lo demás: 495 variables calculadas en orden topológico por el motor |

## Resultados intermedios principales

masa de referencia por punto → σ_c/σ_D/σ_b/σ_conv por punto → ρ_aire →
u_rep → u_ecc → 8 contribuciones por punto → u_combinada → ν_eff → k.

Detalle variable a variable: `semantic-catalog.json` (confidencial) y la
vista «Subprocesos» de la web. Ejemplo numérico completo:
`docs/metrology/NI-MCIT-B-01/WORKED_EXAMPLE.md` (confidencial).
