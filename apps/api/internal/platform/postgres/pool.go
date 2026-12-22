// Package postgres contiene el adaptador de persistencia.
//
// El acceso tipado a los datos se genera con sqlc a partir de
// `db/queries/*.sql`; este paquete solo gestiona el pool de conexiones y las
// comprobaciones de disponibilidad.
package postgres

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/metrocal/platform/apps/api/internal/modules/health/domain"
)

// Open crea el pool de conexiones.
func Open(ctx context.Context, url string, maxConns, minConns int32) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, fmt.Errorf("DATABASE_URL invalida: %w", err)
	}
	cfg.MaxConns = maxConns
	cfg.MinConns = minConns
	cfg.MaxConnLifetime = time.Hour
	cfg.MaxConnIdleTime = 15 * time.Minute
	cfg.HealthCheckPeriod = 30 * time.Second

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("no fue posible crear el pool de conexiones: %w", err)
	}
	return pool, nil
}

// Probe verifica la disponibilidad de PostgreSQL.
type Probe struct {
	pool *pgxpool.Pool
}

// NewProbe construye la sonda de base de datos.
func NewProbe(pool *pgxpool.Pool) *Probe { return &Probe{pool: pool} }

// Name identifica la dependencia.
func (p *Probe) Name() string { return "postgres" }

// Critical indica que sin base de datos el servicio no puede operar.
func (p *Probe) Critical() bool { return true }

// Check mide la latencia de un ping.
func (p *Probe) Check(ctx context.Context) domain.ComponentCheck {
	if p.pool == nil {
		return domain.ComponentCheck{Status: domain.StatusDown, Detail: "pool no inicializado"}
	}

	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()

	start := time.Now()
	if err := p.pool.Ping(ctx); err != nil {
		// El detalle del error va al informe sin exponer credenciales:
		// pgx no incluye la contrasena en el mensaje de un ping fallido.
		return domain.ComponentCheck{
			Status:    domain.StatusDown,
			Detail:    "ping fallido",
			LatencyMS: float64(time.Since(start).Microseconds()) / 1000,
		}
	}
	return domain.ComponentCheck{
		Status:    domain.StatusOK,
		LatencyMS: float64(time.Since(start).Microseconds()) / 1000,
	}
}
