-- +goose Up
-- +goose StatementBegin

-- Revision de una sesion de calibracion y serie de numeracion de certificados.
--
-- La revision la hace un metrologo (identidad de la SESION autenticada, nunca
-- del cuerpo de la peticion) y asigna numero de la serie anual por magnitud
-- (NI-MC-B-0001-2026) si la sesion no traia uno. El documento sigue siendo
-- BORRADOR: la emision oficial corresponde a Metrocal.
ALTER TABLE metrocal.calibration_session
    ADD COLUMN reviewed_by text NOT NULL DEFAULT '',
    ADD COLUMN reviewed_at timestamptz;

-- Correlativo anual por prefijo de magnitud, incrementado en transaccion:
-- sin duplicados bajo concurrencia (el sistema anterior tenia esa carrera).
CREATE TABLE metrocal.certificate_sequence (
    prefix      text NOT NULL,
    year        int NOT NULL,
    last_index  int NOT NULL DEFAULT 0,

    PRIMARY KEY (prefix, year),
    CONSTRAINT certificate_sequence_prefix CHECK (prefix ~ '^[A-Z]{1,3}$'),
    CONSTRAINT certificate_sequence_year CHECK (year BETWEEN 2000 AND 2200)
);

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS metrocal.certificate_sequence;
ALTER TABLE metrocal.calibration_session
    DROP COLUMN IF EXISTS reviewed_by,
    DROP COLUMN IF EXISTS reviewed_at;
-- +goose StatementEnd
