// Package identity transporta la identidad autenticada por el contexto.
//
// Es deliberadamente minimo y sin dependencias de transporte: la capa de
// aplicacion lo usa para saber QUIEN ejecuta un caso de uso sin conocer HTTP.
// La identidad la establece el middleware de autenticacion a partir de la
// sesion verificada; nunca procede de un dato enviado por el cliente.
package identity

import "context"

// Principal es la identidad autenticada que ejecuta la peticion.
type Principal struct {
	ID    string
	Label string
	Role  string
}

type contextKey struct{}

// WithPrincipal devuelve un contexto con la identidad establecida.
func WithPrincipal(ctx context.Context, principal Principal) context.Context {
	return context.WithValue(ctx, contextKey{}, principal)
}

// FromContext recupera la identidad autenticada, si existe.
func FromContext(ctx context.Context) (Principal, bool) {
	principal, ok := ctx.Value(contextKey{}).(Principal)
	return principal, ok
}
