-- +goose Up
-- +goose StatementBegin

-- Plantillas de subproceso (ADR 0014).
--
-- Una plantilla es una instantanea congelada de una parte de una version de
-- metodo: variables, bloques y tablas extraidas textualmente, mas las
-- dependencias externas declaradas como entradas. Nace solo por extraccion,
-- nunca por redaccion: la plataforma no escribe formulas. Se guarda en la
-- base de la instalacion porque su contenido puede ser confidencial.
CREATE TABLE metrocal.subprocess_template (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name                text NOT NULL UNIQUE,
    title               text NOT NULL,
    description         text NOT NULL DEFAULT '',
    origin_version_id   uuid NOT NULL REFERENCES metrocal.method_version (id),
    origin_method_code  text NOT NULL,
    origin_label        text NOT NULL,
    inputs              jsonb NOT NULL DEFAULT '[]'::jsonb,
    variables           jsonb NOT NULL DEFAULT '[]'::jsonb,
    blocks              jsonb NOT NULL DEFAULT '[]'::jsonb,
    reference_tables    jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at          timestamptz NOT NULL DEFAULT now(),

    -- Mismo alfabeto que los codigos de metodo, en minusculas.
    CONSTRAINT subprocess_template_name CHECK (name ~ '^[a-z0-9][a-z0-9-]{1,63}$')
);

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS metrocal.subprocess_template;
-- +goose StatementEnd
