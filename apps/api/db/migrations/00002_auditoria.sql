-- +goose Up
-- +goose StatementBegin

-- Registro de auditoria append-only.
--
-- IMPORTANTE: almacenar en PostgreSQL NO hace inmutable un registro. La
-- inmutabilidad se construye con tres controles combinados:
--   1. Disparadores que rechazan UPDATE y DELETE (este archivo).
--   2. Permisos: el rol de la aplicacion solo recibe INSERT y SELECT.
--   3. Encadenamiento por hash, que permite detectar manipulaciones hechas
--      por un superusuario saltandose los dos controles anteriores.
-- La retencion y los respaldos se describen en docs/architecture/DATABASE.md.
CREATE TABLE metrocal.audit_event (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at     timestamptz NOT NULL DEFAULT now(),
    -- Autor de la accion. NULL solo para procesos del sistema.
    actor_id        uuid,
    actor_label     text        NOT NULL,
    -- Accion en forma `recurso.verbo`, por ejemplo `method_version.approve`.
    action          text        NOT NULL,
    resource_type   text        NOT NULL,
    resource_id     text        NOT NULL,
    correlation_id  text,
    -- Contexto estructurado del evento. No debe contener secretos ni datos
    -- personales innecesarios.
    payload         jsonb       NOT NULL DEFAULT '{}'::jsonb,
    -- Encadenamiento: hash del registro anterior y del actual.
    previous_hash   bytea,
    entry_hash      bytea       NOT NULL,

    CONSTRAINT audit_event_action_formato CHECK (action ~ '^[a-z_]+\.[a-z_]+$'),
    CONSTRAINT audit_event_hash_longitud CHECK (octet_length(entry_hash) = 32)
);

CREATE INDEX audit_event_occurred_at_idx ON metrocal.audit_event (occurred_at DESC);
CREATE INDEX audit_event_resource_idx ON metrocal.audit_event (resource_type, resource_id, occurred_at DESC);
CREATE INDEX audit_event_actor_idx ON metrocal.audit_event (actor_id, occurred_at DESC);
CREATE INDEX audit_event_correlation_idx ON metrocal.audit_event (correlation_id)
    WHERE correlation_id IS NOT NULL;

CREATE OR REPLACE FUNCTION metrocal.reject_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION
        'metrocal.audit_event es append-only: la operacion % no esta permitida', TG_OP
        USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER audit_event_no_update
    BEFORE UPDATE ON metrocal.audit_event
    FOR EACH ROW EXECUTE FUNCTION metrocal.reject_audit_mutation();

CREATE TRIGGER audit_event_no_delete
    BEFORE DELETE ON metrocal.audit_event
    FOR EACH ROW EXECUTE FUNCTION metrocal.reject_audit_mutation();

COMMENT ON TABLE metrocal.audit_event IS
    'Bitacora append-only de acciones auditables, con encadenamiento por hash.';

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TRIGGER IF EXISTS audit_event_no_delete ON metrocal.audit_event;
DROP TRIGGER IF EXISTS audit_event_no_update ON metrocal.audit_event;
DROP FUNCTION IF EXISTS metrocal.reject_audit_mutation();
DROP TABLE IF EXISTS metrocal.audit_event;
-- +goose StatementEnd
