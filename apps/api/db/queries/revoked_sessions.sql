-- name: RevokeSession :exec
INSERT INTO metrocal.revoked_session (token_hash, expires_at)
VALUES (@token_hash, @expires_at)
ON CONFLICT (token_hash) DO NOTHING;

-- name: IsSessionRevoked :one
SELECT EXISTS (
    SELECT 1 FROM metrocal.revoked_session
    WHERE token_hash = @token_hash AND expires_at > now()
) AS revoked;

-- name: PurgeExpiredRevocations :exec
DELETE FROM metrocal.revoked_session WHERE expires_at <= now();
