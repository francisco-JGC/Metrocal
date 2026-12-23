-- name: CreateSubprocessTemplate :one
INSERT INTO metrocal.subprocess_template (
    name, title, description,
    origin_version_id, origin_method_code, origin_label,
    inputs, variables, blocks, reference_tables
) VALUES (
    @name, @title, @description,
    @origin_version_id, @origin_method_code, @origin_label,
    @inputs, @variables, @blocks, @reference_tables
)
RETURNING *;

-- name: ListSubprocessTemplates :many
SELECT * FROM metrocal.subprocess_template ORDER BY created_at DESC;

-- name: GetSubprocessTemplate :one
SELECT * FROM metrocal.subprocess_template WHERE id = @id;
