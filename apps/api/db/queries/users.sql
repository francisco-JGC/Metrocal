-- name: GetUserByEmail :one
SELECT * FROM metrocal.user_account WHERE email = @email AND active;

-- name: GetUserByID :one
SELECT * FROM metrocal.user_account WHERE id = @id AND active;

-- name: CountUsers :one
SELECT count(*) FROM metrocal.user_account;

-- name: CreateUser :one
INSERT INTO metrocal.user_account (email, display_name, password_hash, role)
VALUES (@email, @display_name, @password_hash, @role)
RETURNING *;

-- name: ListUsers :many
SELECT * FROM metrocal.user_account ORDER BY created_at;

-- name: GetUserByIDAny :one
SELECT * FROM metrocal.user_account WHERE id = @id;

-- name: UpdateUserStatus :one
UPDATE metrocal.user_account SET active = @active WHERE id = @id RETURNING *;

-- name: UpdateUserRole :one
UPDATE metrocal.user_account SET role = @role WHERE id = @id RETURNING *;

-- name: UpdateUserPassword :one
UPDATE metrocal.user_account
SET password_hash = @password_hash, password_changed_at = now()
WHERE id = @id
RETURNING *;

-- name: CountActiveAdmins :one
SELECT count(*) FROM metrocal.user_account WHERE role = 'admin' AND active;
