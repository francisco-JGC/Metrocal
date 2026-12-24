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
	"github.com/metrocal/platform/apps/api/internal/platform/postgres"
	db "github.com/metrocal/platform/apps/api/internal/platform/postgres/db"
)

// Repository implementa el puerto de persistencia de usuarios.
type Repository struct {
	pool *pgxpool.Pool
}

// NewRepository construye el repositorio sobre el pool compartido.
func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool}
}

// q devuelve las consultas ligadas a la transacción del contexto, si existe.
func (r *Repository) q(ctx context.Context) *db.Queries {
	return postgres.Querier(ctx, r.pool)
}

// InTransaction ejecuta `fn` con mutación y auditoría atómicas.
func (r *Repository) InTransaction(ctx context.Context, fn func(ctx context.Context) error) error {
	return postgres.WithinTransaction(ctx, r.pool, fn)
}

var errNotFound = errors.New("cuenta no encontrada")

// GetByEmail busca una cuenta activa por su correo.
func (r *Repository) GetByEmail(ctx context.Context, email string) (domain.User, error) {
	row, err := r.q(ctx).GetUserByEmail(ctx, email)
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
	row, err := r.q(ctx).GetUserByID(ctx, parsed)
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
	return r.q(ctx).CountUsers(ctx)
}

// Create da de alta una cuenta.
func (r *Repository) Create(ctx context.Context, user domain.User) (domain.User, error) {
	row, err := r.q(ctx).CreateUser(ctx, db.CreateUserParams{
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
	rows, err := r.q(ctx).ListUsers(ctx)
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
		ID:                identifier,
		Email:             row.Email,
		DisplayName:       row.DisplayName,
		PasswordHash:      row.PasswordHash,
		Role:              domain.Role(row.Role),
		Active:            row.Active,
		PasswordChangedAt: row.PasswordChangedAt.Time,
		CreatedAt:         row.CreatedAt.Time,
	}
}

// GetByIDAny devuelve la cuenta aunque esté desactivada (administración).
func (r *Repository) GetByIDAny(ctx context.Context, id string) (domain.User, error) {
	var parsed pgtype.UUID
	if err := parsed.Scan(id); err != nil {
		return domain.User{}, errNotFound
	}
	row, err := r.q(ctx).GetUserByIDAny(ctx, parsed)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.User{}, errNotFound
	}
	if err != nil {
		return domain.User{}, fmt.Errorf("consulta de usuario: %w", err)
	}
	return toUser(row), nil
}

// SetStatus activa o desactiva una cuenta.
func (r *Repository) SetStatus(ctx context.Context, id string, active bool) (domain.User, error) {
	var parsed pgtype.UUID
	if err := parsed.Scan(id); err != nil {
		return domain.User{}, errNotFound
	}
	row, err := r.q(ctx).UpdateUserStatus(ctx, db.UpdateUserStatusParams{ID: parsed, Active: active})
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.User{}, errNotFound
	}
	if err != nil {
		return domain.User{}, fmt.Errorf("actualización de estado: %w", err)
	}
	return toUser(row), nil
}

// SetRole cambia el rol de una cuenta.
func (r *Repository) SetRole(ctx context.Context, id string, role domain.Role) (domain.User, error) {
	var parsed pgtype.UUID
	if err := parsed.Scan(id); err != nil {
		return domain.User{}, errNotFound
	}
	row, err := r.q(ctx).UpdateUserRole(ctx, db.UpdateUserRoleParams{ID: parsed, Role: string(role)})
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.User{}, errNotFound
	}
	if err != nil {
		return domain.User{}, fmt.Errorf("actualización de rol: %w", err)
	}
	return toUser(row), nil
}

// SetPassword guarda el hash nuevo y sella el instante del cambio.
func (r *Repository) SetPassword(ctx context.Context, id, passwordHash string) (domain.User, error) {
	var parsed pgtype.UUID
	if err := parsed.Scan(id); err != nil {
		return domain.User{}, errNotFound
	}
	row, err := r.q(ctx).UpdateUserPassword(ctx, db.UpdateUserPasswordParams{
		ID:           parsed,
		PasswordHash: passwordHash,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.User{}, errNotFound
	}
	if err != nil {
		return domain.User{}, fmt.Errorf("actualización de contraseña: %w", err)
	}
	return toUser(row), nil
}

// CountActiveAdmins cuenta los administradores activos (salvaguarda).
func (r *Repository) CountActiveAdmins(ctx context.Context) (int64, error) {
	return r.q(ctx).CountActiveAdmins(ctx)
}
