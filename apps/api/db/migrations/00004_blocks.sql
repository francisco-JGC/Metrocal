-- +goose Up
-- +goose StatementBegin

-- Bloques repetibles de un metodo.
--
-- Un bloque es una coleccion de filas sobre la que se ejecutan las mismas
-- formulas: las mediciones de repetibilidad, las posiciones de excentricidad,
-- los puntos de linealidad. En Excel cada fila era una copia de la formula;
-- aqui la formula se declara una vez y el motor la ejecuta por fila.
CREATE TABLE metrocal.method_block (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    version_id    uuid NOT NULL REFERENCES metrocal.method_version (id) ON DELETE CASCADE,
    name          text NOT NULL,
    min_rows      integer NOT NULL DEFAULT 0,
    max_rows      integer,
    description   text NOT NULL DEFAULT '',
    display_order integer NOT NULL DEFAULT 0,
    created_at    timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT method_block_name_unique UNIQUE (version_id, name),
    CONSTRAINT method_block_name_format CHECK (name ~ '^[A-Za-z_][A-Za-z0-9_]{0,63}$'),
    CONSTRAINT method_block_row_bounds CHECK (
        min_rows >= 0 AND (max_rows IS NULL OR max_rows >= min_rows)
    )
);

CREATE INDEX method_block_by_version ON metrocal.method_block (version_id, display_order);

-- Una variable puede pertenecer a un bloque: entonces es una columna y su
-- formula se ejecuta una vez por fila.
ALTER TABLE metrocal.method_variable
    ADD COLUMN block_name text;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE metrocal.method_variable DROP COLUMN IF EXISTS block_name;
DROP TABLE IF EXISTS metrocal.method_block;
-- +goose StatementEnd
