-- +goose Up
-- +goose StatementBegin

-- Invalidacion de sesiones al cambiar la contrasena: la ficha lleva su
-- instante de emision (iat) y toda ficha emitida antes del ultimo cambio de
-- contrasena deja de valer. Al migrar, el valor inicial invalida las fichas
-- vigentes una sola vez (los usuarios vuelven a iniciar sesion).
ALTER TABLE metrocal.user_account
    ADD COLUMN password_changed_at timestamptz NOT NULL DEFAULT now();

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE metrocal.user_account DROP COLUMN IF EXISTS password_changed_at;
-- +goose StatementEnd
