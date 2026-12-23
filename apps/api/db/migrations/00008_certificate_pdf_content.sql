-- +goose Up
-- +goose StatementBegin

-- El PDF del borrador se persiste junto a su registro.
--
-- Guardarlo en la misma fila hace atomicos el documento, su hash y su
-- auditoria, y la descarga queda detras de la autorizacion de la API.
-- Un PDF de certificado pesa cientos de KiB: bytea es suficiente.
ALTER TABLE metrocal.certificate_draft
    ADD COLUMN pdf_content bytea;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE metrocal.certificate_draft DROP COLUMN IF EXISTS pdf_content;
-- +goose StatementEnd
