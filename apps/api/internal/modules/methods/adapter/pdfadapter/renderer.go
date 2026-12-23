// Package pdfadapter conecta el puerto de generacion de PDF del dominio con
// el servicio interno de Chromium.
package pdfadapter

import (
	"context"

	"github.com/metrocal/platform/apps/api/internal/platform/pdf"
)

// Renderer implementa el puerto del dominio sobre el cliente interno.
type Renderer struct {
	client *pdf.Client
}

// NewRenderer construye el adaptador.
func NewRenderer(client *pdf.Client) *Renderer {
	return &Renderer{client: client}
}

// Render convierte el documento HTML en PDF.
func (r *Renderer) Render(ctx context.Context, html string) ([]byte, error) {
	return r.client.Render(ctx, html)
}
