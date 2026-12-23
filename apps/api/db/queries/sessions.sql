-- name: CreateSession :one
INSERT INTO metrocal.calibration_session (
    version_id, reference, instrument_code, technician, inputs,
    client_name, client_address, certificate_number, details
) VALUES (
    @version_id, @reference, @instrument_code, @technician, @inputs,
    @client_name, @client_address, @certificate_number, @details
)
RETURNING *;

-- name: GetSession :one
SELECT * FROM metrocal.calibration_session WHERE id = @id;

-- name: ListSessions :many
SELECT * FROM metrocal.calibration_session
ORDER BY created_at DESC
LIMIT @page_size OFFSET @page_offset;

-- name: UpdateSessionInputs :one
UPDATE metrocal.calibration_session
SET inputs = @inputs, status = @status
WHERE id = @id
RETURNING *;

-- name: CreateRun :one
INSERT INTO metrocal.calculation_run (
    session_id, version_id, kind, status, engine_version, core_version,
    functions_version, inputs, results, intermediate, warnings, provisional,
    trace, error_detail, duration_ms
) VALUES (
    @session_id, @version_id, @kind, @status, @engine_version, @core_version,
    @functions_version, @inputs, @results, @intermediate, @warnings, @provisional,
    @trace, @error_detail, @duration_ms
)
RETURNING *;

-- name: GetRun :one
SELECT * FROM metrocal.calculation_run WHERE id = @id;

-- name: ListRunsBySession :many
SELECT * FROM metrocal.calculation_run
WHERE session_id = @session_id
ORDER BY created_at DESC;

-- name: ListRunsByVersion :many
SELECT * FROM metrocal.calculation_run
WHERE version_id = @version_id
ORDER BY created_at DESC
LIMIT @page_size;

-- name: CreateCertificateDraft :one
INSERT INTO metrocal.certificate_draft (
    run_id, profile, pdf_sha256, pdf_bytes, storage_key, pdf_content
)
VALUES (@run_id, @profile, @pdf_sha256, @pdf_bytes, @storage_key, @pdf_content)
RETURNING *;

-- name: GetCertificateDraftContent :one
SELECT id, run_id, profile, pdf_sha256, pdf_bytes, pdf_content
FROM metrocal.certificate_draft
WHERE id = @id;

-- name: GetCertificateDraft :one
SELECT * FROM metrocal.certificate_draft WHERE id = @id;

-- name: ListCertificateDraftsByRun :many
SELECT * FROM metrocal.certificate_draft
WHERE run_id = @run_id
ORDER BY created_at DESC;

-- name: ReviewSession :one
UPDATE metrocal.calibration_session
SET status = 'approved',
    reviewed_by = @reviewed_by,
    reviewed_at = now(),
    certificate_number = CASE
        WHEN certificate_number = '' THEN @certificate_number
        ELSE certificate_number
    END
WHERE id = @id
RETURNING *;

-- name: NextCertificateIndex :one
INSERT INTO metrocal.certificate_sequence (prefix, year, last_index)
VALUES (@prefix, @year, 1)
ON CONFLICT (prefix, year)
DO UPDATE SET last_index = metrocal.certificate_sequence.last_index + 1
RETURNING last_index;
