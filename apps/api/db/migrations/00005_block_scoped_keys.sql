-- +goose Up
-- +goose StatementBegin

-- La identidad de una variable es (version, bloque, clave).
--
-- Las columnas de bloques distintos comparten nombres naturales (por ejemplo
-- `indicacion` existe en repetibilidad y en excentricidad, igual que en la
-- hoja original). Con la unicidad anterior (version, clave) el upsert de un
-- bloque pisaba las columnas homonimas de otro. El motor ya desambigua con el
-- nombre calificado `bloque__columna`; la base debe hacer lo mismo.
ALTER TABLE metrocal.method_variable
    ALTER COLUMN block_name SET DEFAULT '';

UPDATE metrocal.method_variable SET block_name = '' WHERE block_name IS NULL;

ALTER TABLE metrocal.method_variable
    ALTER COLUMN block_name SET NOT NULL;

ALTER TABLE metrocal.method_variable
    DROP CONSTRAINT method_variable_key_unique;

ALTER TABLE metrocal.method_variable
    ADD CONSTRAINT method_variable_key_unique UNIQUE (version_id, block_name, key);

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE metrocal.method_variable
    DROP CONSTRAINT method_variable_key_unique;
ALTER TABLE metrocal.method_variable
    ADD CONSTRAINT method_variable_key_unique UNIQUE (version_id, key);
ALTER TABLE metrocal.method_variable
    ALTER COLUMN block_name DROP NOT NULL;
ALTER TABLE metrocal.method_variable
    ALTER COLUMN block_name DROP DEFAULT;
-- +goose StatementEnd
