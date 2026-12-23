-- +goose Up
-- +goose StatementBegin

-- Datos administrativos de la calibracion.
--
-- El certificado los necesita (cliente, numero provisional, identificacion
-- del instrumento); proceden de la captura, jamas se inventan. `details`
-- acoge el resto de campos administrativos sin migraciones adicionales
-- (marca, modelo, serie...).
ALTER TABLE metrocal.calibration_session
    ADD COLUMN client_name        text NOT NULL DEFAULT '',
    ADD COLUMN client_address     text NOT NULL DEFAULT '',
    ADD COLUMN certificate_number text NOT NULL DEFAULT '',
    ADD COLUMN details            jsonb NOT NULL DEFAULT '{}'::jsonb;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE metrocal.calibration_session
    DROP COLUMN IF EXISTS client_name,
    DROP COLUMN IF EXISTS client_address,
    DROP COLUMN IF EXISTS certificate_number,
    DROP COLUMN IF EXISTS details;
-- +goose StatementEnd
