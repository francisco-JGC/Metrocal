-- +goose Up
-- +goose StatementBegin

-- Perfiles de certificado por version de metodo.
--
-- Un perfil es una lista ordenada de bloques de presentacion (encabezado,
-- datos del laboratorio, tablas de resultados, notas...) declarada como
-- configuracion, no como codigo. El renderizador la interpreta sobre una
-- ejecucion persistida. La marca de BORRADOR no es configurable: se imprime
-- siempre mientras el metodo no este validado y aprobado.
CREATE TABLE metrocal.certificate_profile (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    version_id  uuid NOT NULL REFERENCES metrocal.method_version (id) ON DELETE CASCADE,
    name        text NOT NULL,
    title       text NOT NULL DEFAULT '',
    -- Bloques de presentacion, en orden. Validados por la aplicacion.
    blocks      jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT certificate_profile_name_unique UNIQUE (version_id, name),
    CONSTRAINT certificate_profile_name_format CHECK (name ~ '^[A-Za-z0-9_+&-]{1,64}$')
);

CREATE INDEX certificate_profile_by_version
    ON metrocal.certificate_profile (version_id, name);

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS metrocal.certificate_profile;
-- +goose StatementEnd
