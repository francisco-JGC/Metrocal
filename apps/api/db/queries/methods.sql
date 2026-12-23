-- name: CreateMethod :one
INSERT INTO metrocal.calibration_method (code, name, description)
VALUES (@code, @name, @description)
RETURNING *;

-- name: GetMethodByCode :one
SELECT * FROM metrocal.calibration_method WHERE code = @code;

-- name: GetMethod :one
SELECT * FROM metrocal.calibration_method WHERE id = @id;

-- name: ListMethods :many
SELECT * FROM metrocal.calibration_method ORDER BY code;

-- name: CreateVersion :one
INSERT INTO metrocal.method_version (method_id, label, numeric_policy, notes)
VALUES (@method_id, @label, @numeric_policy, @notes)
RETURNING *;

-- name: GetVersion :one
SELECT * FROM metrocal.method_version WHERE id = @id;

-- name: ListVersionsByMethod :many
SELECT * FROM metrocal.method_version
WHERE method_id = @method_id
ORDER BY created_at DESC;

-- name: GetCurrentVersion :one
SELECT v.* FROM metrocal.method_version v
JOIN metrocal.calibration_method m ON m.id = v.method_id
WHERE m.code = @code AND v.status = 'current';

-- name: UpdateVersionStatus :one
-- El disparador de la base impide alterar el contenido de una version
-- aprobada; aqui solo se avanza de estado.
UPDATE metrocal.method_version
SET status = @status, approved_by = @approved_by, approved_at = @approved_at,
    row_version = row_version + 1
WHERE id = @id AND row_version = @expected_row_version
RETURNING *;

-- name: UpsertVariable :one
INSERT INTO metrocal.method_variable (
    version_id, key, technical_id, role, data_type, unit, formula,
    constant_value, required, pending_approval, description,
    provenance_sheet, provenance_cell, provenance_note, display_order,
    block_name
) VALUES (
    @version_id, @key, @technical_id, @role, @data_type, @unit, @formula,
    @constant_value, @required, @pending_approval, @description,
    @provenance_sheet, @provenance_cell, @provenance_note, @display_order,
    @block_name
)
ON CONFLICT (version_id, block_name, key) DO UPDATE SET
    technical_id = EXCLUDED.technical_id,
    role = EXCLUDED.role,
    data_type = EXCLUDED.data_type,
    unit = EXCLUDED.unit,
    formula = EXCLUDED.formula,
    constant_value = EXCLUDED.constant_value,
    required = EXCLUDED.required,
    pending_approval = EXCLUDED.pending_approval,
    description = EXCLUDED.description,
    provenance_sheet = EXCLUDED.provenance_sheet,
    provenance_cell = EXCLUDED.provenance_cell,
    provenance_note = EXCLUDED.provenance_note,
    display_order = EXCLUDED.display_order
RETURNING *;

-- name: ListVariables :many
SELECT * FROM metrocal.method_variable
WHERE version_id = @version_id
ORDER BY display_order, key;

-- name: GetVariable :one
SELECT * FROM metrocal.method_variable
WHERE version_id = @version_id AND block_name = @block_name AND key = @key;

-- name: UpdateVariableFormula :one
UPDATE metrocal.method_variable
SET formula = @formula, pending_approval = @pending_approval
WHERE version_id = @version_id AND key = @key
RETURNING *;

-- name: DeleteVariable :exec
DELETE FROM metrocal.method_variable
WHERE version_id = @version_id AND block_name = @block_name AND key = @key;

-- name: UpsertReferenceTable :one
INSERT INTO metrocal.reference_table (
    version_id, name, table_version, columns, rows, provenance
) VALUES (@version_id, @name, @table_version, @columns, @rows, @provenance)
ON CONFLICT (version_id, name) DO UPDATE SET
    table_version = EXCLUDED.table_version,
    columns = EXCLUDED.columns,
    rows = EXCLUDED.rows,
    provenance = EXCLUDED.provenance
RETURNING *;

-- name: ListReferenceTables :many
SELECT * FROM metrocal.reference_table
WHERE version_id = @version_id
ORDER BY name;

-- name: UpsertFormSection :one
INSERT INTO metrocal.form_section (
    version_id, key, title, description, repeatable, min_rows, max_rows, display_order
) VALUES (@version_id, @key, @title, @description, @repeatable, @min_rows, @max_rows, @display_order)
ON CONFLICT (version_id, key) DO UPDATE SET
    title = EXCLUDED.title,
    description = EXCLUDED.description,
    repeatable = EXCLUDED.repeatable,
    min_rows = EXCLUDED.min_rows,
    max_rows = EXCLUDED.max_rows,
    display_order = EXCLUDED.display_order
RETURNING *;

-- name: ListFormSections :many
SELECT * FROM metrocal.form_section
WHERE version_id = @version_id
ORDER BY display_order, key;

-- name: CreateFormField :one
INSERT INTO metrocal.form_field (
    section_id, variable_key, label, help_text, control, unit, required, display_order, config
) VALUES (@section_id, @variable_key, @label, @help_text, @control, @unit, @required, @display_order, @config)
RETURNING *;

-- name: ListFormFieldsByVersion :many
SELECT f.* FROM metrocal.form_field f
JOIN metrocal.form_section s ON s.id = f.section_id
WHERE s.version_id = @version_id
ORDER BY s.display_order, f.display_order;

-- name: DeleteFormFieldsBySection :exec
DELETE FROM metrocal.form_field WHERE section_id = @section_id;

-- name: UpsertBlock :one
INSERT INTO metrocal.method_block (
    version_id, name, min_rows, max_rows, description, display_order
) VALUES (@version_id, @name, @min_rows, @max_rows, @description, @display_order)
ON CONFLICT (version_id, name) DO UPDATE SET
    min_rows = EXCLUDED.min_rows,
    max_rows = EXCLUDED.max_rows,
    description = EXCLUDED.description,
    display_order = EXCLUDED.display_order
RETURNING *;

-- name: ListBlocks :many
SELECT * FROM metrocal.method_block
WHERE version_id = @version_id
ORDER BY display_order, name;

-- name: DeleteBlock :exec
DELETE FROM metrocal.method_block
WHERE version_id = @version_id AND name = @name;

-- name: UpsertCertificateProfile :one
INSERT INTO metrocal.certificate_profile (version_id, name, title, blocks)
VALUES (@version_id, @name, @title, @blocks)
ON CONFLICT (version_id, name) DO UPDATE SET
    title = EXCLUDED.title,
    blocks = EXCLUDED.blocks,
    updated_at = now()
RETURNING *;

-- name: ListCertificateProfiles :many
SELECT * FROM metrocal.certificate_profile
WHERE version_id = @version_id
ORDER BY name;

-- name: GetCertificateProfile :one
SELECT * FROM metrocal.certificate_profile
WHERE version_id = @version_id AND name = @name;

-- name: DeleteCertificateProfile :exec
DELETE FROM metrocal.certificate_profile
WHERE version_id = @version_id AND name = @name;
