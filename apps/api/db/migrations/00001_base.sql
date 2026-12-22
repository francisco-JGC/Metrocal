-- +goose Up
-- +goose StatementBegin

-- Extensiones minimas. `pgcrypto` aporta gen_random_uuid() para las claves
-- primarias; `citext` se usa en identificadores insensibles a mayusculas
-- (correos electronicos, codigos de instrumento).
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

-- Esquema de la aplicacion. Mantenerlo separado de `public` facilita los
-- permisos y evita colisiones con objetos de extensiones.
CREATE SCHEMA IF NOT EXISTS metrocal;

-- Marca de tiempo de actualizacion, aplicada por disparador.
CREATE OR REPLACE FUNCTION metrocal.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

COMMENT ON SCHEMA metrocal IS
    'Objetos de la plataforma de gestion metrologica.';

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP FUNCTION IF EXISTS metrocal.set_updated_at();
DROP SCHEMA IF EXISTS metrocal CASCADE;
-- +goose StatementEnd
