// Package postgresadapter persiste el catálogo de patrones en PostgreSQL.
package postgresadapter

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/metrocal/platform/apps/api/internal/modules/patterns/domain"
	"github.com/metrocal/platform/apps/api/internal/platform/postgres"
	db "github.com/metrocal/platform/apps/api/internal/platform/postgres/db"
)

// Repository implementa el puerto de persistencia del catálogo.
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
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return domain.ErrDuplicate
	}
	return fmt.Errorf("persistencia de patrones: %w", err)
}

// toDate convierte la fecha ISO del dominio (” = sin fecha) a pgtype.Date.
func toDate(iso string) pgtype.Date {
	if iso == "" {
		return pgtype.Date{}
	}
	parsed, err := time.Parse("2006-01-02", iso)
	if err != nil {
		return pgtype.Date{}
	}
	return pgtype.Date{Time: parsed, Valid: true}
}

func fromDate(date pgtype.Date) string {
	if !date.Valid {
		return ""
	}
	return date.Time.Format("2006-01-02")
}

func toPattern(row db.MetrocalMethodPattern) domain.Pattern {
	id, _ := row.ID.Value()
	identifier, _ := id.(string)
	return domain.Pattern{
		ID:              identifier,
		MethodCode:      row.MethodCode,
		Equipment:       row.Equipment,
		Code:            row.Code,
		Brand:           row.Brand,
		Traceability:    row.Traceability,
		Certificate:     row.Certificate,
		UsageType:       row.UsageType,
		NextCalibration: fromDate(row.NextCalibration),
		Active:          row.Active,
		CreatedAt:       row.CreatedAt.Time,
		UpdatedAt:       row.UpdatedAt.Time,
	}
}

// Create inserta un patrón nuevo.
func (r *Repository) Create(ctx context.Context, pattern domain.Pattern) (domain.Pattern, error) {
	row, err := r.q(ctx).CreatePattern(ctx, db.CreatePatternParams{
		MethodCode:      pattern.MethodCode,
		Equipment:       pattern.Equipment,
		Code:            pattern.Code,
		Brand:           pattern.Brand,
		Traceability:    pattern.Traceability,
		Certificate:     pattern.Certificate,
		UsageType:       pattern.UsageType,
		NextCalibration: toDate(pattern.NextCalibration),
	})
	if err != nil {
		return domain.Pattern{}, translate(err)
	}
	return toPattern(row), nil
}

// Update reemplaza los datos de un patrón.
func (r *Repository) Update(ctx context.Context, pattern domain.Pattern) (domain.Pattern, error) {
	id, err := parse(pattern.ID)
	if err != nil {
		return domain.Pattern{}, err
	}
	row, err := r.q(ctx).UpdatePattern(ctx, db.UpdatePatternParams{
		ID:              id,
		Equipment:       pattern.Equipment,
		Code:            pattern.Code,
		Brand:           pattern.Brand,
		Traceability:    pattern.Traceability,
		Certificate:     pattern.Certificate,
		UsageType:       pattern.UsageType,
		NextCalibration: toDate(pattern.NextCalibration),
	})
	if err != nil {
		return domain.Pattern{}, translate(err)
	}
	return toPattern(row), nil
}

// SetStatus habilita o inhabilita un patrón.
func (r *Repository) SetStatus(ctx context.Context, id string, active bool) (domain.Pattern, error) {
	parsed, err := parse(id)
	if err != nil {
		return domain.Pattern{}, err
	}
	row, err := r.q(ctx).SetPatternStatus(ctx, db.SetPatternStatusParams{ID: parsed, Active: active})
	if err != nil {
		return domain.Pattern{}, translate(err)
	}
	return toPattern(row), nil
}

// Get devuelve un patrón por identificador.
func (r *Repository) Get(ctx context.Context, id string) (domain.Pattern, error) {
	parsed, err := parse(id)
	if err != nil {
		return domain.Pattern{}, err
	}
	row, err := r.q(ctx).GetPattern(ctx, parsed)
	if err != nil {
		return domain.Pattern{}, translate(err)
	}
	return toPattern(row), nil
}

// ListByMethod devuelve el catálogo de un método.
func (r *Repository) ListByMethod(ctx context.Context, methodCode string) ([]domain.Pattern, error) {
	rows, err := r.q(ctx).ListPatternsByMethod(ctx, methodCode)
	if err != nil {
		return nil, translate(err)
	}
	patterns := make([]domain.Pattern, 0, len(rows))
	for _, row := range rows {
		patterns = append(patterns, toPattern(row))
	}
	return patterns, nil
}
