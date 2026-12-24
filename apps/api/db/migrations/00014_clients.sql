-- +goose Up
-- +goose StatementBegin

-- Clientes del laboratorio: el solicitante de los servicios de calibracion.
-- El certificado sigue imprimiendo los textos capturados en la sesion (la
-- fuente documental); el catalogo evita reteclear y unifica nombres.
CREATE TABLE metrocal.client (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_name  text NOT NULL,
    contact_name  text NOT NULL DEFAULT '',
    email         text NOT NULL DEFAULT '',
    phone         text NOT NULL DEFAULT '',
    address       text NOT NULL DEFAULT '',
    active        boolean NOT NULL DEFAULT true,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT client_company_name_present CHECK (length(trim(company_name)) > 0),
    CONSTRAINT client_email_format CHECK (email = '' OR position('@' in email) > 1)
);

CREATE INDEX client_by_company ON metrocal.client (lower(company_name));

CREATE TRIGGER client_touch
    BEFORE UPDATE ON metrocal.client
    FOR EACH ROW EXECUTE FUNCTION metrocal.set_updated_at();

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS metrocal.client;
-- +goose StatementEnd
