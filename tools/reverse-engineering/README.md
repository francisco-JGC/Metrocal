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
# Registra el hash y los metadatos de los documentos originales.
uv run metrocal-re hash data/raw --output data/output/manifiesto.json

# Inventario de fórmulas de un libro de Excel.
uv run metrocal-re inventory data/raw/metodo.xlsx --output data/output/formulas.json
```
