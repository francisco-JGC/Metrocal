// Package pdf habla con el servicio interno de conversion HTML -> PDF.
package pdf

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"
)

// ErrUnavailable indica que el servicio de PDF no respondio.
var ErrUnavailable = errors.New("el servicio de PDF no esta disponible")

// Client convierte documentos HTML en PDF via el servicio interno.
type Client struct {
	baseURL string
	token   string
	http    *http.Client
}

// NewClient construye el cliente. `baseURL` apunta al servicio interno.
func NewClient(baseURL, token string) *Client {
	return &Client{
		baseURL: baseURL,
		token:   token,
		http:    &http.Client{Timeout: 90 * time.Second},
	}
}

// Render convierte el HTML en PDF.
func (c *Client) Render(ctx context.Context, html string) ([]byte, error) {
	request, err := http.NewRequestWithContext(
		ctx, http.MethodPost, c.baseURL+"/pdf", bytes.NewReader([]byte(html)),
	)
	if err != nil {
		return nil, fmt.Errorf("solicitud de PDF invalida: %w", err)
	}
	request.Header.Set("Content-Type", "text/html; charset=utf-8")
	if c.token != "" {
		request.Header.Set("Authorization", "Bearer "+c.token)
	}
	response, err := c.http.Do(request)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("el servicio de PDF devolvio %d", response.StatusCode)
	}
	// El tamano se acota para no agotar memoria ante una respuesta anomala.
	content, err := io.ReadAll(io.LimitReader(response.Body, 32<<20))
	if err != nil {
		return nil, fmt.Errorf("no fue posible leer el PDF: %w", err)
	}
	return content, nil
}
