// Package domain define el núcleo del módulo de clientes: el solicitante de
// los servicios de calibración. No conoce HTTP ni persistencia.
package domain

import (
	"context"
	"errors"
	"strings"
	"time"
)

// Client es un cliente del laboratorio.
type Client struct {
	ID          string    `json:"id"`
	CompanyName string    `json:"company_name"`
	ContactName string    `json:"contact_name"`
	Email       string    `json:"email"`
	Phone       string    `json:"phone"`
	Address     string    `json:"address"`
	Active      bool      `json:"active"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

// Errores del dominio de clientes.
var (
	ErrNotFound = errors.New("el cliente no existe")
	ErrInvalid  = errors.New("datos de cliente no admisibles")
)

// Validate comprueba los campos mínimos de un cliente.
func (c Client) Validate() error {
	if strings.TrimSpace(c.CompanyName) == "" {
		return ErrInvalid
	}
	if c.Email != "" && !strings.Contains(c.Email[1:], "@") {
		return ErrInvalid
	}
	return nil
}

// Repository es el puerto de persistencia de clientes.
type Repository interface {
	Create(ctx context.Context, client Client) (Client, error)
	Update(ctx context.Context, client Client) (Client, error)
	SetStatus(ctx context.Context, id string, active bool) (Client, error)
	Get(ctx context.Context, id string) (Client, error)
	List(ctx context.Context) ([]Client, error)
}

// Auditor registra las acciones sobre clientes en la bitácora.
type Auditor interface {
	Record(ctx context.Context, action, resourceType, resourceID string, payload map[string]any) error
}

// TransactionRunner ejecuta mutación y auditoría atómicamente.
type TransactionRunner interface {
	InTransaction(ctx context.Context, fn func(ctx context.Context) error) error
}
