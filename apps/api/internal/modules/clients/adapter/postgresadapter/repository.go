// Package postgresadapter persiste el catálogo de clientes en PostgreSQL.
package postgresadapter

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/metrocal/platform/apps/api/internal/modules/clients/domain"
	"github.com/metrocal/platform/apps/api/internal/platform/postgres"
	db "github.com/metrocal/platform/apps/api/internal/platform/postgres/db"
)

// Repository implementa el puerto de persistencia de clientes.
type Repository struct {
	pool *pgxpool.Pool
}

// NewRepository construye el repositorio sobre el pool compartido.
func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool}
}

func (r *Repository) q(ctx context.Context) *db.Queries {
	return postgres.Querier(ctx, r.pool)
}

// InTransaction ejecuta `fn` con mutación y auditoría atómicas.
func (r *Repository) InTransaction(ctx context.Context, fn func(ctx context.Context) error) error {
	return postgres.WithinTransaction(ctx, r.pool, fn)
}

func parse(id string) (pgtype.UUID, error) {
	var parsed pgtype.UUID
	if err := parsed.Scan(id); err != nil {
		return parsed, domain.ErrNotFound
	}
	return parsed, nil
}

func translate(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrNotFound
	}
	return fmt.Errorf("persistencia de clientes: %w", err)
}

func toClient(row db.MetrocalClient) domain.Client {
	id, _ := row.ID.Value()
	identifier, _ := id.(string)
	return domain.Client{
		ID:          identifier,
		CompanyName: row.CompanyName,
		ContactName: row.ContactName,
		Email:       row.Email,
		Phone:       row.Phone,
		Address:     row.Address,
		Active:      row.Active,
		CreatedAt:   row.CreatedAt.Time,
		UpdatedAt:   row.UpdatedAt.Time,
	}
}

// Create inserta un cliente nuevo.
func (r *Repository) Create(ctx context.Context, client domain.Client) (domain.Client, error) {
	row, err := r.q(ctx).CreateClient(ctx, db.CreateClientParams{
		CompanyName: client.CompanyName,
		ContactName: client.ContactName,
		Email:       client.Email,
		Phone:       client.Phone,
		Address:     client.Address,
	})
	if err != nil {
		return domain.Client{}, translate(err)
	}
	return toClient(row), nil
}

// Update reemplaza los datos de contacto de un cliente.
func (r *Repository) Update(ctx context.Context, client domain.Client) (domain.Client, error) {
	id, err := parse(client.ID)
	if err != nil {
		return domain.Client{}, err
	}
	row, err := r.q(ctx).UpdateClient(ctx, db.UpdateClientParams{
		ID:          id,
		CompanyName: client.CompanyName,
		ContactName: client.ContactName,
		Email:       client.Email,
		Phone:       client.Phone,
		Address:     client.Address,
	})
	if err != nil {
		return domain.Client{}, translate(err)
	}
	return toClient(row), nil
}

// SetStatus habilita o inhabilita un cliente.
func (r *Repository) SetStatus(ctx context.Context, id string, active bool) (domain.Client, error) {
	parsed, err := parse(id)
	if err != nil {
		return domain.Client{}, err
	}
	row, err := r.q(ctx).SetClientStatus(ctx, db.SetClientStatusParams{ID: parsed, Active: active})
	if err != nil {
		return domain.Client{}, translate(err)
	}
	return toClient(row), nil
}

// Get devuelve un cliente por identificador.
func (r *Repository) Get(ctx context.Context, id string) (domain.Client, error) {
	parsed, err := parse(id)
	if err != nil {
		return domain.Client{}, err
	}
	row, err := r.q(ctx).GetClient(ctx, parsed)
	if err != nil {
		return domain.Client{}, translate(err)
	}
	return toClient(row), nil
}

// List devuelve el catálogo completo.
func (r *Repository) List(ctx context.Context) ([]domain.Client, error) {
	rows, err := r.q(ctx).ListClients(ctx)
	if err != nil {
		return nil, translate(err)
	}
	clients := make([]domain.Client, 0, len(rows))
	for _, row := range rows {
		clients = append(clients, toClient(row))
	}
	return clients, nil
}
