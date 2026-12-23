-- +goose Up
-- +goose StatementBegin

-- Cuentas de usuario y roles de la plataforma.
--
-- Cuatro roles cerrados: administrador (todo), metrologo (configura metodos
-- y ejecuta), tecnico (captura y ejecuta calibraciones) y auditor (solo
-- lectura). La contrasena se guarda unicamente como hash bcrypt.
CREATE TABLE metrocal.user_account (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email         text NOT NULL,
    display_name  text NOT NULL DEFAULT '',
    password_hash text NOT NULL,
    role          text NOT NULL,
    active        boolean NOT NULL DEFAULT true,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT user_account_email_unique UNIQUE (email),
    CONSTRAINT user_account_email_format CHECK (position('@' in email) > 1),
    CONSTRAINT user_account_role_valid CHECK (
        role IN ('admin', 'metrologo', 'tecnico', 'auditor')
    )
);

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS metrocal.user_account;
-- +goose StatementEnd
