// Package postgresadapter persiste las cuentas de usuario en PostgreSQL.
package postgresadapter

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/metrocal/platform/apps/api/internal/modules/auth/domain"
	db "github.com/metrocal/platform/apps/api/internal/platform/postgres/db"
)

// Repository implementa el puerto de persistencia de usuarios.
type Repository struct {
	queries *db.Queries
}

// NewRepository construye el repositorio sobre el pool compartido.
func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{queries: db.New(pool)}
}

var errNotFound = errors.New("cuenta no encontrada")

// GetByEmail busca una cuenta activa por su correo.
func (r *Repository) GetByEmail(ctx context.Context, email string) (domain.User, error) {
	row, err := r.queries.GetUserByEmail(ctx, email)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.User{}, errNotFound
	}
	if err != nil {
		return domain.User{}, fmt.Errorf("consulta de usuario: %w", err)
	}
	return toUser(row), nil
}

// GetByID busca una cuenta activa por su identificador.
func (r *Repository) GetByID(ctx context.Context, id string) (domain.User, error) {
	var parsed pgtype.UUID
	if err := parsed.Scan(id); err != nil {
		return domain.User{}, errNotFound
	}
	row, err := r.queries.GetUserByID(ctx, parsed)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.User{}, errNotFound
	}
	if err != nil {
		return domain.User{}, fmt.Errorf("consulta de usuario: %w", err)
	}
	return toUser(row), nil
}

// Count cuenta todas las cuentas, activas o no.
func (r *Repository) Count(ctx context.Context) (int64, error) {
	return r.queries.CountUsers(ctx)
}

// Create da de alta una cuenta.
func (r *Repository) Create(ctx context.Context, user domain.User) (domain.User, error) {
	row, err := r.queries.CreateUser(ctx, db.CreateUserParams{
		Email:        user.Email,
		DisplayName:  user.DisplayName,
		PasswordHash: user.PasswordHash,
		Role:         string(user.Role),
	})
	if err != nil {
		return domain.User{}, fmt.Errorf("alta de usuario: %w", err)
	}
	return toUser(row), nil
}

// List enumera todas las cuentas.
func (r *Repository) List(ctx context.Context) ([]domain.User, error) {
	rows, err := r.queries.ListUsers(ctx)
	if err != nil {
		return nil, fmt.Errorf("listado de usuarios: %w", err)
	}
	users := make([]domain.User, 0, len(rows))
	for _, row := range rows {
		users = append(users, toUser(row))
	}
	return users, nil
}

func toUser(row db.MetrocalUserAccount) domain.User {
	id, _ := row.ID.Value()
	identifier, _ := id.(string)
	return domain.User{
		ID:           identifier,
		Email:        row.Email,
		DisplayName:  row.DisplayName,
		PasswordHash: row.PasswordHash,
		Role:         domain.Role(row.Role),
		Active:       row.Active,
		CreatedAt:    row.CreatedAt.Time,
	}
}
