// Package engine es el adaptador de salida hacia el motor de calculo en Rust.
//
// Es el unico punto del backend autorizado a hablar con el motor. La logica
// matematica NO se replica aqui: este paquete solo transporta contratos.
package engine

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/metrocal/platform/apps/api/internal/modules/health/domain"
	"github.com/metrocal/platform/apps/api/internal/platform/httpx"
)

// Client habla con la interfaz interna del motor.
type Client struct {
	baseURL string
	token   string
	http    *http.Client
}

// NewClient construye el cliente del motor.
func NewClient(baseURL, token string, timeout time.Duration) *Client {
	return &Client{
		baseURL: strings.TrimRight(baseURL, "/"),
		token:   token,
		http: &http.Client{
			Timeout: timeout,
			Transport: &http.Transport{
				MaxIdleConns:        20,
				MaxIdleConnsPerHost: 10,
				IdleConnTimeout:     90 * time.Second,
			},
		},
	}
}

// ErrEngineUnavailable indica que el motor no respondio.
var ErrEngineUnavailable = errors.New("el motor de calculo no esta disponible")

// FunctionDescription describe una funcion del catalogo del motor.
type FunctionDescription struct {
	Name        string `json:"name"`
	MinArgs     int    `json:"min_args"`
	MaxArgs     *int   `json:"max_args"`
	Description string `json:"description"`
}

// Versions identifica las versiones que ejecutaron un calculo.
type Versions struct {
	Engine    string `json:"engine"`
	Core      string `json:"core"`
	Functions string `json:"functions"`
}

// HealthResponse es la respuesta de las sondas del motor.
type HealthResponse struct {
	Status   string   `json:"status"`
	Service  string   `json:"service"`
	Versions Versions `json:"versions"`
}

// FunctionCatalog obtiene el catalogo de funciones autorizadas.
func (c *Client) FunctionCatalog(ctx context.Context) ([]FunctionDescription, error) {
	var catalog []FunctionDescription
	if err := c.do(ctx, http.MethodGet, "/v1/catalog/functions", nil, &catalog); err != nil {
		return nil, err
	}
	return catalog, nil
}

// Evaluate envia una solicitud de calculo y devuelve la respuesta cruda.
//
// El backend no interpreta los numeros: los persiste junto con la traza y las
// versiones que el motor reporta.
func (c *Client) Evaluate(ctx context.Context, request any) (json.RawMessage, error) {
	var response json.RawMessage
	if err := c.do(ctx, http.MethodPost, "/v1/calculations/evaluate", request, &response); err != nil {
		return nil, err
	}
	return response, nil
}

// ValidateMethod valida una definicion de metodo sin ejecutarla.
func (c *Client) ValidateMethod(ctx context.Context, request any) (json.RawMessage, error) {
	var response json.RawMessage
	if err := c.do(ctx, http.MethodPost, "/v1/methods/validate", request, &response); err != nil {
		return nil, err
	}
	return response, nil
}

func (c *Client) do(ctx context.Context, method, path string, payload, out any) error {
	var body io.Reader
	if payload != nil {
		encoded, err := json.Marshal(payload)
		if err != nil {
			return fmt.Errorf("no fue posible serializar la solicitud al motor: %w", err)
		}
		body = bytes.NewReader(encoded)
	}

	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, body)
	if err != nil {
		return fmt.Errorf("solicitud al motor invalida: %w", err)
	}
	req.Header.Set("Accept", "application/json")
	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	// El token nunca se registra en logs ni se propaga al cliente final.
	req.Header.Set("Authorization", "Bearer "+c.token)
	if id := httpx.CorrelationID(ctx); id != "" {
		req.Header.Set(httpx.HeaderCorrelationID, id)
	}

	resp, err := c.http.Do(req)
	if err != nil {
		return fmt.Errorf("%w: %v", ErrEngineUnavailable, err)
	}
	defer func() { _ = resp.Body.Close() }()

	// Se acota la lectura para que una respuesta anomala no agote la memoria.
	limited := io.LimitReader(resp.Body, 32<<20)
	raw, err := io.ReadAll(limited)
	if err != nil {
		return fmt.Errorf("no fue posible leer la respuesta del motor: %w", err)
	}

	if resp.StatusCode >= 400 {
		return &RemoteError{StatusCode: resp.StatusCode, Body: raw}
	}
	if out == nil {
		return nil
	}
	if err := json.Unmarshal(raw, out); err != nil {
		return fmt.Errorf("respuesta del motor ilegible: %w", err)
	}
	return nil
}

// RemoteError representa un error devuelto por el motor.
type RemoteError struct {
	StatusCode int
	Body       []byte
}

func (e *RemoteError) Error() string {
	return fmt.Sprintf("el motor devolvio el estado %d", e.StatusCode)
}

// Probe verifica la disponibilidad del motor.
type Probe struct {
	client *Client
}

// NewProbe construye la sonda del motor.
func NewProbe(client *Client) *Probe { return &Probe{client: client} }

// Name identifica la dependencia.
func (p *Probe) Name() string { return "engine" }

// Critical indica que sin motor no se pueden ejecutar calculos.
func (p *Probe) Critical() bool { return true }

// Check consulta la sonda de disponibilidad del motor.
func (p *Probe) Check(ctx context.Context) domain.ComponentCheck {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()

	start := time.Now()
	var health HealthResponse
	if err := p.client.do(ctx, http.MethodGet, "/readyz", nil, &health); err != nil {
		return domain.ComponentCheck{
			Status:    domain.StatusDown,
			Detail:    "sonda del motor fallida",
			LatencyMS: float64(time.Since(start).Microseconds()) / 1000,
		}
	}

	status := domain.StatusOK
	if health.Status != "ok" {
		status = domain.StatusDegraded
	}
	return domain.ComponentCheck{
		Status:    status,
		Detail:    "motor " + health.Versions.Engine,
		LatencyMS: float64(time.Since(start).Microseconds()) / 1000,
	}
}
