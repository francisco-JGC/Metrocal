-- +goose Up
-- +goose StatementBegin

-- Catalogo de patrones por metodo (masas patron, termohigrometros...): lo que
-- alimenta los selects de la captura y la tabla de patrones del certificado.
-- Se aisla por metodo porque habra mas metodos ademas del B-01. Los VALORES
-- metrologicos (masa convencional, incertidumbre, mpe) NO viven aqui: estan
-- en las tablas de referencia del metodo y solo los mantiene quien versiona
-- el metodo. Un patron jamas se borra: se inhabilita (trazabilidad).
CREATE TABLE metrocal.method_pattern (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    method_code      text NOT NULL,
    equipment        text NOT NULL DEFAULT '',
    code             text NOT NULL,
    brand            text NOT NULL DEFAULT '',
    traceability     text NOT NULL DEFAULT '',
    certificate      text NOT NULL DEFAULT '',
    usage_type       text NOT NULL DEFAULT 'campo',
    next_calibration date,
    active           boolean NOT NULL DEFAULT true,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT method_pattern_method_present CHECK (length(trim(method_code)) > 0),
    CONSTRAINT method_pattern_code_present CHECK (length(trim(code)) > 0),
    CONSTRAINT method_pattern_unique UNIQUE (method_code, code)
);

CREATE INDEX method_pattern_by_method ON metrocal.method_pattern (method_code, lower(code));

CREATE TRIGGER method_pattern_touch
    BEFORE UPDATE ON metrocal.method_pattern
    FOR EACH ROW EXECUTE FUNCTION metrocal.set_updated_at();

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS metrocal.method_pattern;
-- +goose StatementEnd
