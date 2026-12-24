-- name: CreatePattern :one
INSERT INTO metrocal.method_pattern
    (method_code, equipment, code, brand, traceability, certificate, usage_type, next_calibration)
VALUES (@method_code, @equipment, @code, @brand, @traceability, @certificate, @usage_type, @next_calibration)
RETURNING *;

-- name: UpdatePattern :one
UPDATE metrocal.method_pattern
SET equipment = @equipment, code = @code, brand = @brand, traceability = @traceability,
    certificate = @certificate, usage_type = @usage_type, next_calibration = @next_calibration
WHERE id = @id
RETURNING *;

-- name: SetPatternStatus :one
UPDATE metrocal.method_pattern SET active = @active WHERE id = @id RETURNING *;

-- name: GetPattern :one
SELECT * FROM metrocal.method_pattern WHERE id = @id;

-- name: ListPatternsByMethod :many
-- Un metodo ve su catalogo propio mas el compartido ('all'), igual que el
-- sistema de referencia (los termohigrometros sirven a varios metodos).
SELECT * FROM metrocal.method_pattern
WHERE method_code IN (@method_code::text, 'all')
ORDER BY equipment, lower(code);
