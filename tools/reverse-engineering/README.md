# Ingeniería inversa — Metrocal

Herramientas de análisis y validación de los métodos de calibración.

**Python no es una dependencia de producción.** Estas utilidades se ejecutan
fuera de la plataforma, sobre copias autorizadas y anonimizadas de los
documentos originales, para producir evidencia que alimenta la definición
versionada de cada método.

## Reglas de manejo de evidencia

- Los archivos originales se conservan **sin modificar** en `data/raw/`
  (ignorado por Git) y se registran con su hash SHA-256.
- Ningún archivo confidencial de Metrocal se versiona ni se envía a servicios
  externos.
- Los datos de clientes se anonimizan antes de cualquier análisis compartido.
- Las discrepancias entre el procedimiento documentado y la hoja de cálculo se
  **registran**, nunca se corrigen en silencio.

## Entorno

```bash
cd tools/reverse-engineering
uv sync                 # crea .venv e instala dependencias
uv run pytest           # pruebas
uv run ruff check .     # linting
uv run mypy             # tipado estricto
```

## Comandos

```bash
# Ingeniería inversa completa: genera los 17 artefactos y los diagramas.
uv run metrocal-re analyze \
  --sources sources/NI-MCIT-B-01 \
  --output  outputs/NI-MCIT-B-01

# Registra el hash y los metadatos de los documentos originales.
uv run metrocal-re hash sources/NI-MCIT-B-01 --output outputs/manifiesto.json

# Comprueba que los originales no han cambiado.
uv run metrocal-re verify sources/NI-MCIT-B-01 --manifest outputs/manifiesto.json

# Inventario de fórmulas directamente desde un XLSX, cuando esté disponible.
uv run metrocal-re inventory sources/NI-MCIT-B-01/metodo.xlsx --output outputs/formulas.json
```

## Arquitectura

Responsabilidades separadas; **no se usan expresiones regulares como
analizador**.

```
src/metrocal_re/
├── evidence.py          hash y manifiesto de las fuentes
├── ooxml/               carga tipada del inventario OOXML
├── formula/             lexer · AST · parser · render · traslación A1
├── analysis/            expansión · tablas · grafo · catálogo ·
│                        algoritmos · clasificación · certificados
└── reporting/           artefactos y diagramas Mermaid
```

## Qué NO se versiona

`sources/`, `outputs/` y `docs/metrology/NI-MCIT-B-01/` están excluidos de
Git. Contienen material confidencial de Metrocal, cuyo `LEEME.md` prohíbe
expresamente publicarlo o subirlo a repositorios públicos.

Las pruebas usan un **libro sintético** y no dependen de esas fuentes: una
copia limpia del repositorio pasa `pytest` sin tener los archivos.
