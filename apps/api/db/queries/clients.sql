-- name: CreateClient :one
INSERT INTO metrocal.client (company_name, contact_name, email, phone, address)
VALUES (@company_name, @contact_name, @email, @phone, @address)
RETURNING *;

-- name: UpdateClient :one
UPDATE metrocal.client
SET company_name = @company_name, contact_name = @contact_name,
    email = @email, phone = @phone, address = @address
WHERE id = @id
RETURNING *;

-- name: SetClientStatus :one
UPDATE metrocal.client SET active = @active WHERE id = @id RETURNING *;

-- name: GetClient :one
SELECT * FROM metrocal.client WHERE id = @id;

-- name: ListClients :many
SELECT * FROM metrocal.client ORDER BY lower(company_name);
