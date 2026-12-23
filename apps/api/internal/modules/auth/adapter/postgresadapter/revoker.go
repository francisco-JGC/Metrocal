// Revocacion de sesiones sobre PostgreSQL.

package postgresadapter

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	db "github.com/metrocal/platform/apps/api/internal/platform/postgres/db"
)

// Revoke registra la ficha revocada y purga las caducadas de paso.
func (r *Repository) Revoke(ctx context.Context, tokenHash []byte, expiresAt time.Time) error {
	if err := r.queries.PurgeExpiredRevocations(ctx); err != nil {
		return fmt.Errorf("purga de revocaciones: %w", err)
	}
	err := r.queries.RevokeSession(ctx, db.RevokeSessionParams{
		TokenHash: tokenHash,
		ExpiresAt: pgtype.Timestamptz{Time: expiresAt, Valid: true},
	})
	if err != nil {
		return fmt.Errorf("revocacion de sesion: %w", err)
	}
	return nil
}

// IsRevoked consulta si la ficha esta revocada y aun no caduco.
func (r *Repository) IsRevoked(ctx context.Context, tokenHash []byte) (bool, error) {
	revoked, err := r.queries.IsSessionRevoked(ctx, tokenHash)
	if err != nil {
		return false, fmt.Errorf("consulta de revocacion: %w", err)
	}
	return revoked, nil
}
