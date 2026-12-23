-- +goose Up
-- +goose StatementBegin

-- Revocacion efectiva de sesiones.
--
-- Las fichas de sesion son HMAC sin estado; para poder revocarlas antes de
-- su expiracion se registra el hash de la ficha revocada hasta que caduque.
-- El cierre de sesion inserta aqui; la verificacion de identidad consulta.
CREATE TABLE metrocal.revoked_session (
    token_hash  bytea PRIMARY KEY,
    revoked_at  timestamptz NOT NULL DEFAULT now(),
    expires_at  timestamptz NOT NULL,

    CONSTRAINT revoked_session_hash_length CHECK (octet_length(token_hash) = 32)
);

CREATE INDEX revoked_session_expiry ON metrocal.revoked_session (expires_at);

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS metrocal.revoked_session;
-- +goose StatementEnd
