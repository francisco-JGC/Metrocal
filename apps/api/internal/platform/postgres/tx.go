// Transacciones transportadas por el contexto.
//
// Las operaciones de negocio y su evento de auditoria deben confirmarse o
// revertirse JUNTOS: el patron aqui es abrir una transaccion, guardarla en el
// contexto y que repositorios y grabador de auditoria la usen si existe.

package postgres

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	db "github.com/metrocal/platform/apps/api/internal/platform/postgres/db"
)

type txKey struct{}

// WithinTransaction ejecuta `fn` dentro de una transaccion unica.
//
// Si el contexto ya transporta una transaccion, se reutiliza (las operaciones
// anidadas comparten la misma); si `fn` devuelve error, TODO se revierte.
func WithinTransaction(
	ctx context.Context, pool *pgxpool.Pool, fn func(ctx context.Context) error,
) error {
	if _, nested := ctx.Value(txKey{}).(pgx.Tx); nested {
		return fn(ctx)
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("no fue posible abrir la transaccion: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if err := fn(context.WithValue(ctx, txKey{}, tx)); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("no fue posible confirmar la transaccion: %w", err)
	}
	return nil
}

// Querier devuelve las consultas ligadas a la transaccion del contexto, o al
// pool si no hay transaccion activa.
func Querier(ctx context.Context, pool *pgxpool.Pool) *db.Queries {
	if tx, inTx := ctx.Value(txKey{}).(pgx.Tx); inTx {
		return db.New(tx)
	}
	return db.New(pool)
}
