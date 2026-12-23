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
