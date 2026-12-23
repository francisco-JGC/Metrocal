-- name: InsertAuditEvent :one
-- Inserta un evento de auditoria encadenado al anterior.
INSERT INTO metrocal.audit_event (
    actor_id,
    actor_label,
    action,
    resource_type,
    resource_id,
    correlation_id,
    payload,
    previous_hash,
    entry_hash
) VALUES (
    @actor_id,
    @actor_label,
    @action,
    @resource_type,
    @resource_id,
    @correlation_id,
    @payload,
    @previous_hash,
    @entry_hash
)
RETURNING id, occurred_at, entry_hash;

-- name: GetLastAuditHash :one
-- Devuelve el hash del ultimo evento registrado, base del encadenamiento.
SELECT entry_hash
FROM metrocal.audit_event
ORDER BY id DESC
LIMIT 1;

-- name: ListAuditEventsByResource :many
-- Historial de un recurso, de lo mas reciente a lo mas antiguo.
SELECT
    id,
    occurred_at,
    actor_id,
    actor_label,
    action,
    resource_type,
    resource_id,
    correlation_id,
    payload,
    previous_hash,
    entry_hash
FROM metrocal.audit_event
WHERE resource_type = @resource_type
  AND resource_id = @resource_id
ORDER BY id DESC
LIMIT @page_size OFFSET @page_offset;

-- name: ListRecentAuditEvents :many
-- Ultimos eventos de toda la plataforma, para el panel de auditoria.
SELECT
    id,
    occurred_at,
    actor_id,
    actor_label,
    action,
    resource_type,
    resource_id,
    correlation_id,
    payload,
    previous_hash,
    entry_hash
FROM metrocal.audit_event
ORDER BY id DESC
LIMIT @page_size OFFSET @page_offset;

-- name: AcquireAuditChainLock :exec
-- Serializa el encadenamiento de la bitacora entre transacciones. El cerrojo
-- consultivo se libera automaticamente al confirmar o revertir.
SELECT pg_advisory_xact_lock(815001);

-- name: ListAllAuditEvents :many
-- Recorrido completo para verificar el encadenamiento por hash.
SELECT id, actor_label, action, resource_type, resource_id,
       coalesce(correlation_id, '') AS correlation_id, payload,
       previous_hash, entry_hash
FROM metrocal.audit_event
ORDER BY id;
