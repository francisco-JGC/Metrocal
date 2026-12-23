"""Catalogo semantico del metodo NI-MCIT-B-01.

Asigna a cada variable de la configuracion ejecutable un nombre comprensible
en espanol, una descripcion metrologica, su subproceso y su papel funcional.

Fuentes de la evidencia: las formulas del libro original (fase 1-2), la
documentacion de ingenieria inversa (`docs/metrology/NI-MCIT-B-01/`) y la
validacion contra Microsoft Excel (fase 3). **Lo que no tiene evidencia se
marca `pendiente_confirmar: true`**: su significado debe confirmarlo el
responsable metrologico de Metrocal, nunca inventarse.
"""

from __future__ import annotations

import re
from typing import Any

#: Subprocesos del metodo, en el orden del flujo funcional.
# Etiquetas de columnas de tablas de referencia, por nombre de tabla del motor.
#
# Son capa de presentacion: los nombres del motor (c1..c19) no cambian jamas
# porque las formulas los referencian. Cada columna es (etiqueta, unidad,
# regla_documentada); la regla es la relacion que la CABECERA del libro
# original declara para columnas calculadas — sirve para AVISAR de
# inconsistencias al editar, nunca para autocorregir (linea roja: las
# discrepancias se registran, no se corrigen en silencio). Solo se etiqueta
# lo que la cabecera del original evidencia; el resto queda sin etiqueta.
TABLE_COLUMNS: dict[str, list[tuple[str, str, str]]] = {
    # BD Patron!B14:T110 — catalogo de masas patron. Cabeceras del original.
    "tblbd_patronmasa": [
        ("N.º", "", ""),
        ("Código del patrón", "", ""),
        ("Marca", "", ""),
        ("Clase", "", ""),
        ("Masa nominal mN", "", ""),
        ("Error del certificado δmc", "", ""),
        ("Masa convencional mc", "", "mc = mN + δmc"),
        ("Incertidumbre del certificado U95", "", ""),
        ("Deriva máxima Dmax", "", "Dmax = 4/3 · mpe"),
        ("Incertidumbre por deriva u(δmD)", "", "u(δmD) = Dmax/√3"),
        ("Fecha de revisión de deriva", "", ""),
        ("Error máximo permitido mpe", "", ""),
        ("Fecha de calibración", "", ""),
        ("Laboratorio / certificado", "", ""),
        ("Material", "", ""),
        ("Densidad ρ", "kg/m³", ""),
        ("Incertidumbre u(ρ)", "kg/m³", ""),
        ("Cota superior mN+(mpe−U95)", "", "mN + (mpe − U95)"),
        ("Cota inferior mN−(mpe−U95)", "", "mN − (mpe − U95)"),
    ],
    # BD Patron!C6:L10 — catalogo de termohigrometros (cabeceras de la fila 5;
    # la fila 4 agrupa H-I como exactitud del fabricante y J-K como exactitud
    # del certificado).
    "rng_bd_patron_c6_l10": [
        ("Código del equipo", "", ""),
        ("Marca", "", ""),
        ("t máx", "°C", ""),
        ("Resolución t", "°C", ""),
        ("Resolución HR", "%", ""),
        ("Exactitud t (fabricante)", "°C", ""),
        ("Exactitud HR (fabricante)", "%", ""),
        ("Exactitud t (certificado)", "°C", ""),
        ("Exactitud HR (certificado)", "%", ""),
        ("Fecha de calibración", "", ""),
    ],
    # kU(E)!E69:Y70 — tabla de factores de cobertura.
    "rng_ku_e_e69_y70": [
        ("Grados efectivos de libertad ν", "", ""),
        ("Factor de cobertura k", "", ""),
    ],
}

SUBPROCESSES: dict[str, str] = {
    "identificacion": "Identificación y configuración del instrumento",
    "ambiente": "Condiciones ambientales",
    "patrones": "Selección de patrones y composición de masas",
    "aire": "Densidad del aire y empuje",
    "linealidad": "Linealidad (indicación y error por punto)",
    "repetibilidad": "Repetibilidad",
    "excentricidad": "Excentricidad",
    "presupuesto": "Presupuesto de incertidumbre por punto",
    "cobertura": "Grados de libertad y factor de cobertura",
    "resultados": "Resultados por punto de calibración",
    "cmc": "Capacidad de medición y calibración (CMC)",
    "certificado": "Certificado",
}

#: Significado de las columnas de los bloques de composicion por punto.
_COMPOSITION_COLUMNS: dict[str, tuple[str, str, str | None, bool]] = {
    # columna: (nombre, descripcion, unidad, pendiente_confirmar)
    "codigo": (
        "Código del patrón",
        "Identificador del patrón de masa seleccionado del catálogo; una fila "
        "por masa que compone el punto.",
        None,
        False,
    ),
    "mn": (
        "Masa nominal del patrón",
        "Valor nominal del patrón, tomado del catálogo por su código.",
        "g",
        False,
    ),
    "mc": (
        "Masa convencional del patrón",
        "Masa convencional certificada del patrón (catálogo). La suma de la "
        "columna es la masa de referencia del punto.",
        "g",
        False,
    ),
    "u_dmc": (
        "Incertidumbre del certificado (U95)",
        "Incertidumbre expandida del certificado de calibración del patrón "
        "(k=2), del catálogo. En el presupuesto entra dividida entre 2.",
        "mg",
        False,
    ),
    "u_dmd": (
        "Incertidumbre por deriva",
        "Contribución por deriva del patrón entre calibraciones, derivada del "
        "mpe del catálogo (D/√3 en el original).",
        "mg",
        False,
    ),
    "u_dmb": (
        "Incertidumbre por empuje del aire",
        "Contribución por empuje del aire sobre el patrón, calculada en el "
        "subproceso de densidad del aire y buscada aquí por código.",
        "mg",
        False,
    ),
    "u_dmconv": (
        "Incertidumbre por convección",
        "Contribución por convección térmica según la diferencia de "
        "temperatura configurada, interpolada de la tabla del original "
        "(deltaMconv).",
        "mg",
        False,
    ),
}

#: Significado de las columnas del bloque de empuje.
_BUOYANCY_COLUMNS: dict[str, tuple[str, str, str | None, bool]] = {
    "codigo": (
        "Código del patrón",
        "Patrón sobre el que se evalúa el empuje (la lista de códigos en uso).",
        None,
        False,
    ),
    "mn_kg": ("Masa nominal", "Masa nominal del patrón en kilogramos.", "kg", False),
    "mpe_kg": ("Error máximo permitido", "mpe del patrón en kilogramos.", "kg", False),
    "u_mpe": (
        "Incertidumbre de la masa",
        "Término (0.1·ρ₀/ρ_ref + mpe/(4·mN))/√3 del original.",
        None,
        True,
    ),
    "rho": ("Densidad del patrón", "Densidad del material, del catálogo.", "kg/m³", False),
    "u_rho": (
        "Incertidumbre de la densidad",
        "Incertidumbre estándar de la densidad del material, del catálogo.",
        "kg/m³",
        False,
    ),
    "correccion": (
        "Corrección por empuje",
        "−mN·(ρ_aire − ρ₀)/ρ_patrón: masa de aire desplazada respecto a la "
        "condición de referencia (ρ₀ = 1.2 kg/m³).",
        "kg",
        False,
    ),
    "factor_u": (
        "Factor de incertidumbre del empuje",
        "√(u(ρ_aire)²/ρ² + (ρ_aire−ρ₀)²·u(ρ)²/ρ⁴).",
        None,
        False,
    ),
    "producto_u": (
        "Producto intermedio",
        "Corrección × término de masa (columna AJ del original).",
        None,
        True,
    ),
    "u_dmb_kg": (
        "u(δmB) del patrón",
        "Incertidumbre por empuje del patrón: corrección × factor.",
        "kg",
        False,
    ),
}

#: Contribuciones del presupuesto por punto (filas 12-19 de kU(E)).
_BUDGET_ROWS: dict[int, tuple[str, str, bool]] = {
    12: (
        "Contribución por resolución",
        "Resolución d del instrumento: d/√12 (distribución rectangular), convertida a kg.",
        False,
    ),
    13: (
        "Contribución por resolución (segundo término)",
        "E5/√48 en el original, con E5 = E4 = d. El fundamento del divisor "
        "√48 no está documentado en el libro.",
        True,
    ),
    14: ("Contribución por repetibilidad", "u_rep convertida a kg.", False),
    15: ("Contribución por excentricidad", "u_ecc convertida a kg.", False),
    16: (
        "Contribución de los certificados de los patrones",
        "σ_c del punto (suma de U95 de sus masas) dividida entre 2 (k=2) y convertida a kg.",
        False,
    ),
    17: (
        "Contribución por deriva de los patrones",
        "σ_D del punto convertida a kg.",
        False,
    ),
    18: ("Contribución por empuje del aire", "σ_b del punto convertida a kg.", False),
    19: (
        "Contribución por convección",
        "σ_conv del punto convertida a kg; solo si la diferencia de "
        "temperatura configurada no es cero.",
        False,
    ),
}

#: Columnas de la zona de resultados por fila (T..Y de kU(E)).
_RESULT_COLUMNS: dict[str, tuple[str, str]] = {
    "t": ("Masa de referencia", "Masa convencional del punto (fila de linealidad)."),
    "u": ("Indicación corregida", "Indicación menos lectura sin carga."),
    "v": ("Error de indicación", "Indicación corregida menos masa de referencia."),
    "w": ("Factor de cobertura k", "k del punto (2 si ν_eff > 20; si no, tabla)."),
    "x": (
        "Incertidumbre expandida U",
        "u combinada del punto × k, en la unidad de presentación. Conserva el "
        "escalón de fila del original (discrepancia D1, pendiente de decisión).",
    ),
    "y": ("CMC aplicable", "CMC del punto convertida a la unidad del patrón."),
}

#: Escalares con nombre propio.
_SCALARS: dict[str, tuple[str, str, str, str | None, bool]] = {
    # clave: (nombre, descripcion, subproceso, unidad, pendiente)
    "c_general_i4": (
        "Equipo de medición ambiental",
        "Código del termohigrómetro usado, del catálogo de equipos ambientales (BD Patron!C6:L10).",
        "ambiente",
        None,
        False,
    ),
    "c_general_i5": (
        "Marca del equipo ambiental",
        "Marca del termohigrómetro, buscada en el catálogo por su código.",
        "ambiente",
        None,
        False,
    ),
    "c_general_i9": (
        "Exactitud de temperatura (±)",
        "Exactitud de certificado del termohigrómetro para temperatura; es el "
        "± que acompaña a la temperatura media en el certificado.",
        "ambiente",
        "°C",
        False,
    ),
    "c_general_i14": (
        "Exactitud de humedad (±)",
        "Exactitud de certificado del termohigrómetro para humedad relativa; "
        "es el ± que acompaña a la humedad media en el certificado.",
        "ambiente",
        "%",
        False,
    ),
    "c_general_i19": (
        "Exactitud de presión (±)",
        "± de la presión atmosférica del certificado (constante del libro).",
        "ambiente",
        "hPa",
        False,
    ),
    "UnidadEscala": (
        "Unidad de la escala",
        "Unidad del instrumento bajo calibración (g, kg o lb).",
        "identificacion",
        None,
        False,
    ),
    "UnidadPatron": (
        "Unidad de los patrones",
        "En el libro original es derivada (= unidad de la escala); aquí se "
        "captura y debe coincidir.",
        "identificacion",
        None,
        False,
    ),
    "c_calibracion_c16": (
        "Resolución d",
        "División de escala del instrumento. También gobierna los decimales "
        "de presentación del certificado (regla decim).",
        "identificacion",
        None,
        False,
    ),
    "c_ku_e_e6": (
        "Diferencia de temperatura para convección",
        "ΔT que activa la corrección por convección (0 la desactiva); "
        "selecciona la columna de la tabla deltaMconv.",
        "identificacion",
        "°C",
        False,
    ),
    "PuntoRep": (
        "Punto de repetibilidad",
        "Número del punto de calibración (1-10) usado en la prueba de repetibilidad.",
        "identificacion",
        None,
        False,
    ),
    "PuntoEcc": (
        "Punto de excentricidad",
        "Número del punto de calibración (1-10) usado en la prueba de excentricidad.",
        "identificacion",
        None,
        False,
    ),
    "c_ku_e_w34": (
        "Unidad de la segunda tabla",
        "Unidad (g o kg) de la segunda tabla de resultados de los perfiles lb&kg.",
        "certificado",
        None,
        False,
    ),
    "c_general_i6": (
        "Temperatura inicial",
        "Temperatura ambiental al inicio.",
        "ambiente",
        "°C",
        False,
    ),
    "c_general_i7": (
        "Temperatura final",
        "Temperatura ambiental al final.",
        "ambiente",
        "°C",
        False,
    ),
    "c_general_i11": ("Humedad relativa inicial", "HR al inicio.", "ambiente", "%", False),
    "c_general_i12": ("Humedad relativa final", "HR al final.", "ambiente", "%", False),
    "c_general_i16": (
        "Presión inicial",
        "Presión barométrica al inicio.",
        "ambiente",
        "hPa",
        False,
    ),
    "c_general_i17": ("Presión final", "Presión barométrica al final.", "ambiente", "hPa", False),
    "c_general_i8": (
        "Temperatura media",
        "Promedio de temperatura inicial y final.",
        "ambiente",
        "°C",
        False,
    ),
    "c_general_i13": (
        "Humedad relativa media",
        "Promedio de HR inicial y final.",
        "ambiente",
        "%",
        False,
    ),
    "c_general_i18": (
        "Presión media",
        "Promedio de presión inicial y final.",
        "ambiente",
        "hPa",
        False,
    ),
    "c_ku_e_e4": (
        "Resolución (alias)",
        "Copia de la resolución d para el presupuesto.",
        "presupuesto",
        None,
        False,
    ),
    "c_ku_e_e5": (
        "Parámetro E5",
        "Igual a la resolución d en el libro. Su papel exacto (contribución "
        "H13 con divisor √48) no está documentado.",
        "presupuesto",
        None,
        True,
    ),
    "c_ku_e_x3": (
        "Densidad de aire de referencia ρ₀",
        "1.2 kg/m³, condición de referencia.",
        "aire",
        "kg/m³",
        False,
    ),
    "c_ku_e_x4": (
        "Densidad de referencia de patrones",
        "8000 kg/m³ (acero convencional).",
        "aire",
        "kg/m³",
        False,
    ),
    "c_ku_e_x5": (
        "Presión (alias)",
        "Presión media para la fórmula de densidad del aire.",
        "aire",
        "hPa",
        False,
    ),
    "c_ku_e_x6": (
        "Humedad (alias)",
        "HR media para la fórmula de densidad del aire.",
        "aire",
        "%",
        False,
    ),
    "c_ku_e_x7": (
        "Temperatura (alias)",
        "Temperatura media para la fórmula de densidad del aire.",
        "aire",
        "°C",
        False,
    ),
    "c_ku_e_x8": (
        "Densidad del aire ρ_aire",
        "Fórmula aproximada (CIPM simplificada): (0.348444·P − HR·(0.00252·T "
        "− 0.020582))/(273.15 + T).",
        "aire",
        "kg/m³",
        False,
    ),
    "c_ku_e_x9": ("u rectangular de la presión", "|P_ini − P_fin|/√12.", "aire", "hPa", False),
    "c_ku_e_x10": ("u rectangular de la humedad", "|HR_ini − HR_fin|/√12.", "aire", "%", False),
    "c_ku_e_x11": ("u rectangular de la temperatura", "|T_ini − T_fin|/√12.", "aire", "°C", False),
    "c_ku_e_x12": (
        "Incertidumbre de la densidad del aire",
        "Combinación relativa de las u de presión, humedad y temperatura, escalada por ρ_aire.",
        "aire",
        "kg/m³",
        False,
    ),
    "c_calibracion_c39": (
        "Masa del punto de repetibilidad",
        "Masa de referencia del punto elegido para repetibilidad, en la unidad de la escala.",
        "repetibilidad",
        None,
        False,
    ),
    "c_calibracion_c50": (
        "Masa del punto de excentricidad",
        "Masa de referencia del punto elegido para excentricidad, en la unidad de la escala.",
        "excentricidad",
        None,
        False,
    ),
    "u_rep": (
        "Incertidumbre de repetibilidad u_rep",
        "Desviación estándar muestral de las diferencias (ceros excluidos) "
        "entre √n. Nombre definido del libro original.",
        "repetibilidad",
        None,
        False,
    ),
    "c_calibracion_c52": (
        "Desviación máxima de excentricidad",
        "Mayor desviación absoluta respecto a la posición central.",
        "excentricidad",
        None,
        False,
    ),
    "c_calibracion_c53": (
        "Denominador de excentricidad",
        "2 × masa del punto × √3 (distribución rectangular).",
        "excentricidad",
        None,
        False,
    ),
    "u_ecc": (
        "Incertidumbre de excentricidad u_ecc",
        "Indicación central × desviación máxima / denominador. Nombre definido del libro original.",
        "excentricidad",
        None,
        False,
    ),
    "c_ku_e_g38": (
        "n de repetibilidad",
        "Número de mediciones de repetibilidad capturadas.",
        "cobertura",
        None,
        False,
    ),
    "c_ku_e_g39": ("Grados de libertad de repetibilidad", "n − 1.", "cobertura", None, False),
    "c_ku_e_g40": (
        "u_rep convertida",
        "u_rep en la unidad de los patrones.",
        "cobertura",
        None,
        False,
    ),
}

_BUDGET_RE = re.compile(r"^c_ku_e_([h-q])(1[2-9]|20)$")
_POWER_RE = re.compile(r"^c_ku_e_g(4[1-9]|50)$")
_VARIANCE_RE = re.compile(r"^c_ku_e_([h-q])42_var$")
_NEFF_RE = re.compile(r"^c_ku_e_g(5[1-9]|60)$")
_K_RE = re.compile(r"^c_ku_e_h(5[1-9]|60)_k$")
_RESULT_RE = re.compile(r"^c_ku_e_([t-y])(2[1-9]|3[01])$")
_SECOND_RE = re.compile(r"^c_ku_e_([t-y])(3[6-9]|4[0-6])$")
_CMC_RE = re.compile(r"^c_cmc_([jlm])(1[6-9]|2[0-6])$")
_CMC_COEF_RE = re.compile(r"^c_cmc_([jkmnopq])([678])$")
_SUM_RE = re.compile(r"^(punto|sigma_c|sigma_D|sigma_b|sigma_conv)(10|[1-9])$")

#: Letra de columna de presupuesto -> numero de punto.
_BUDGET_POINT = {letter: index for index, letter in enumerate("hijklmnopq", start=1)}

_SUM_NAMES = {
    "punto": (
        "Masa de referencia del punto {n}",
        "Suma de las masas convencionales de los patrones que componen el punto {n}.",
        "patrones",
        "g",
    ),
    "sigma_c": (
        "σ_c del punto {n}",
        "Suma de las incertidumbres de certificado (U95) de las masas del punto {n}.",
        "patrones",
        "mg",
    ),
    "sigma_D": (
        "σ_D del punto {n}",
        "Suma de las contribuciones por deriva de las masas del punto {n}.",
        "patrones",
        "mg",
    ),
    "sigma_b": (
        "σ_b del punto {n}",
        "Suma de las contribuciones por empuje de las masas del punto {n}.",
        "patrones",
        "mg",
    ),
    "sigma_conv": (
        "σ_conv del punto {n}",
        "Suma de las contribuciones por convección de las masas del punto {n}.",
        "patrones",
        "mg",
    ),
}


def describe(key: str, block: str) -> dict[str, Any]:
    """Semantica de una variable: nombre, descripcion, subproceso, pendiente.

    Devuelve un diccionario con `nombre`, `descripcion`, `subproceso`,
    `unidad` (opcional) y `pendiente_confirmar`. Para claves sin evidencia
    devuelve nombre tecnico y `pendiente_confirmar: True`.
    """
    # --- columnas de bloque ---------------------------------------------------
    if block.startswith("comp_punto_"):
        point = block.removeprefix("comp_punto_")
        name, description, unit, pending = _COMPOSITION_COLUMNS[key]
        return {
            "nombre": f"{name} (punto {point})",
            "descripcion": description,
            "subproceso": "patrones",
            "unidad": unit,
            "pendiente_confirmar": pending,
        }
    if block == "empuje":
        name, description, unit, pending = _BUOYANCY_COLUMNS[key]
        return {
            "nombre": name,
            "descripcion": description,
            "subproceso": "aire",
            "unidad": unit,
            "pendiente_confirmar": pending,
        }
    if block == "linealidad":
        names = {
            "masa_conv": (
                "Masa de referencia",
                "Masa convencional del punto, en la unidad de la escala (la fila 1 es el punto cero).",
                False,
            ),
            "indicacion": ("Indicación", "Lectura del instrumento con la carga.", False),
            "sin_carga": ("Lectura sin carga", "Lectura del instrumento sin carga (cero).", False),
            "indicacion_corr": (
                "Indicación corregida",
                "Indicación menos lectura sin carga.",
                False,
            ),
            "error_ind": (
                "Error de indicación",
                "Indicación corregida menos masa de referencia.",
                False,
            ),
        }
        name, description, pending = names[key]
        return {
            "nombre": name,
            "descripcion": description,
            "subproceso": "linealidad",
            "unidad": None,
            "pendiente_confirmar": pending,
        }
    if block == "repetibilidad":
        names = {
            "indicacion": ("Indicación", "Lectura con la carga del punto de repetibilidad.", False),
            "sin_carga": ("Lectura sin carga", "Lectura sin carga antes de cada medición.", False),
            "diferencia": ("Diferencia", "Indicación menos lectura sin carga.", False),
        }
        name, description, pending = names[key]
        return {
            "nombre": name,
            "descripcion": description,
            "subproceso": "repetibilidad",
            "unidad": None,
            "pendiente_confirmar": pending,
        }
    if block == "excentricidad":
        names = {
            "indicacion": (
                "Indicación",
                "Lectura en cada posición del plato (centro y cuatro posiciones).",
                False,
            ),
            "sin_carga": ("Lectura sin carga", "Lectura sin carga antes de cada posición.", False),
            "diferencia": ("Diferencia", "Indicación menos lectura sin carga.", False),
            "desviacion": (
                "Desviación respecto al centro",
                "Diferencia de la posición menos la del centro.",
                False,
            ),
        }
        name, description, pending = names[key]
        return {
            "nombre": name,
            "descripcion": description,
            "subproceso": "excentricidad",
            "unidad": None,
            "pendiente_confirmar": pending,
        }

    # --- escalares con nombre propio -------------------------------------------
    if key in _SCALARS:
        name, description, subprocess, unit, pending = _SCALARS[key]
        return {
            "nombre": name,
            "descripcion": description,
            "subproceso": subprocess,
            "unidad": unit,
            "pendiente_confirmar": pending,
        }

    # --- familias sistematicas ---------------------------------------------------
    if match := _SUM_RE.match(key):
        prefix, point = match.group(1), match.group(2)
        name, description, subprocess, unit = _SUM_NAMES[prefix]
        return {
            "nombre": name.format(n=point),
            "descripcion": description.format(n=point),
            "subproceso": subprocess,
            "unidad": unit,
            "pendiente_confirmar": False,
        }
    if match := _BUDGET_RE.match(key):
        letter, row = match.group(1), int(match.group(2))
        point_number = _BUDGET_POINT[letter]
        if row == 20:
            return {
                "nombre": f"Incertidumbre combinada u_c (punto {point_number})",
                "descripcion": "Raíz de la suma cuadrática de las ocho contribuciones del punto.",
                "subproceso": "presupuesto",
                "unidad": "kg",
                "pendiente_confirmar": False,
            }
        name, description, pending = _BUDGET_ROWS[row]
        return {
            "nombre": f"{name} (punto {point_number})",
            "descripcion": description,
            "subproceso": "presupuesto",
            "unidad": "kg",
            "pendiente_confirmar": pending,
        }
    if match := _POWER_RE.match(key):
        point_number = int(match.group(1)) - 40
        return {
            "nombre": f"u_c⁴ (punto {point_number})",
            "descripcion": "Cuarta potencia de la incertidumbre combinada (Welch-Satterthwaite).",
            "subproceso": "cobertura",
            "unidad": None,
            "pendiente_confirmar": False,
        }
    if match := _VARIANCE_RE.match(key):
        point_number = _BUDGET_POINT[match.group(1)]
        return {
            "nombre": f"Término de repetibilidad⁴/ν (punto {point_number})",
            "descripcion": "Contribución de repetibilidad a la cuarta entre sus grados de libertad.",
            "subproceso": "cobertura",
            "unidad": None,
            "pendiente_confirmar": False,
        }
    if match := _NEFF_RE.match(key):
        point_number = int(match.group(1)) - 50
        return {
            "nombre": f"Grados de libertad efectivos ν_eff (punto {point_number})",
            "descripcion": "u_c⁴ dividido por el término de repetibilidad (Welch-Satterthwaite).",
            "subproceso": "cobertura",
            "unidad": None,
            "pendiente_confirmar": False,
        }
    if match := _K_RE.match(key):
        point_number = int(match.group(1)) - 50
        return {
            "nombre": f"Factor de cobertura k (punto {point_number})",
            "descripcion": "2 si ν_eff > 20; si no, de la tabla t-Student del original.",
            "subproceso": "cobertura",
            "unidad": None,
            "pendiente_confirmar": False,
        }
    if match := _RESULT_RE.match(key):
        letter, row = match.group(1), int(match.group(2))
        name, description = _RESULT_COLUMNS[letter]
        return {
            "nombre": f"{name} (fila {row - 20})",
            "descripcion": description + " La fila 1 es el punto cero.",
            "subproceso": "resultados",
            "unidad": None,
            "pendiente_confirmar": False,
        }
    if match := _SECOND_RE.match(key):
        letter, row = match.group(1), int(match.group(2))
        name, _ = _RESULT_COLUMNS[letter]
        return {
            "nombre": f"{name} en la segunda unidad (fila {row - 35})",
            "descripcion": "Conversión lb/kg de la tabla principal, para los perfiles lb&kg.",
            "subproceso": "certificado",
            "unidad": None,
            "pendiente_confirmar": False,
        }
    if match := _CMC_RE.match(key):
        letter, row = match.group(1), int(match.group(2))
        cmc_names: dict[str, tuple[str, str]] = {
            "j": ("Masa del punto en gramos", "Masa de referencia de la fila convertida a gramos."),
            "l": (
                "CMC por curva polinómica",
                "Curva por tramos con los coeficientes del original.",
            ),
            "m": (
                "CMC escalonada",
                "CMC del tramo correspondiente a la masa (valores K del original).",
            ),
        }
        name, description = cmc_names[letter]
        return {
            "nombre": f"{name} (fila {row - 15})",
            "descripcion": description,
            "subproceso": "cmc",
            "unidad": None,
            "pendiente_confirmar": False,
        }
    if _CMC_COEF_RE.match(key):
        return {
            "nombre": f"Coeficiente CMC {key.removeprefix('c_cmc_').upper()}",
            "descripcion": "Parámetro de la tabla CMC del original (los vacíos valen 0: discrepancia D3).",
            "subproceso": "cmc",
            "unidad": None,
            "pendiente_confirmar": False,
        }
    if key == "switch":
        return {
            "nombre": "Conmutador de empuje",
            "descripcion": "'Sí' usa el cálculo de empuje por patrón (valor vigente del libro).",
            "subproceso": "aire",
            "unidad": None,
            "pendiente_confirmar": False,
        }

    # --- sin evidencia ------------------------------------------------------------
    return {
        "nombre": key,
        "descripcion": "Significado pendiente de confirmar con Metrocal.",
        "subproceso": "presupuesto",
        "unidad": None,
        "pendiente_confirmar": True,
    }
