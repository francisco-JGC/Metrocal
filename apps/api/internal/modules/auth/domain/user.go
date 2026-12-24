// Package domain define el nucleo del modulo de autenticacion: usuarios,
// roles y la politica de autorizacion. No conoce HTTP ni persistencia.
package domain

import (
	"context"
	"errors"
	"strings"
	"time"
)

// Role es uno de los cuatro roles cerrados de la plataforma.
type Role string

// Roles disponibles.
const (
	RoleAdmin     Role = "admin"
	RoleMetrologo Role = "metrologo"
	RoleTecnico   Role = "tecnico"
	RoleAuditor   Role = "auditor"
)

// Valid indica si el rol es uno de los cuatro conocidos.
func (r Role) Valid() bool {
	switch r {
	case RoleAdmin, RoleMetrologo, RoleTecnico, RoleAuditor:
		return true
	}
	return false
}

// User es una cuenta de la plataforma.
type User struct {
	ID           string `json:"id"`
	Email        string `json:"email"`
	DisplayName  string `json:"display_name"`
	PasswordHash string `json:"-"`
	Role         Role   `json:"role"`
	Active       bool   `json:"active"`
	// PasswordChangedAt invalida toda ficha emitida antes de este instante.
	PasswordChangedAt time.Time `json:"-"`
	CreatedAt         time.Time `json:"created_at"`
}

// Errores del dominio de autenticacion.
var (
	ErrInvalidCredentials  = errors.New("credenciales invalidas")
	ErrNotAuthenticated    = errors.New("se requiere iniciar sesion")
	ErrForbidden           = errors.New("el rol no permite esta operacion")
	ErrAlreadyBootstrapped = errors.New("ya existe al menos una cuenta")
)

// Repository es el puerto de persistencia de usuarios.
type Repository interface {
	GetByEmail(ctx context.Context, email string) (User, error)
	GetByID(ctx context.Context, id string) (User, error)
	Count(ctx context.Context) (int64, error)
	Create(ctx context.Context, user User) (User, error)
	List(ctx context.Context) ([]User, error)
	// GetByIDAny devuelve la cuenta aunque este desactivada (administracion).
	GetByIDAny(ctx context.Context, id string) (User, error)
	SetStatus(ctx context.Context, id string, active bool) (User, error)
	SetRole(ctx context.Context, id string, role Role) (User, error)
	SetPassword(ctx context.Context, id, passwordHash string) (User, error)
	CountActiveAdmins(ctx context.Context) (int64, error)
}

// TransactionRunner ejecuta una mutacion y su auditoria atomicamente.
type TransactionRunner interface {
	InTransaction(ctx context.Context, fn func(ctx context.Context) error) error
}

// Auditor registra las acciones de gestion de cuentas en la bitacora.
type Auditor interface {
	Record(ctx context.Context, action, resourceType, resourceID string, payload map[string]any) error
}

// SessionRevoker registra fichas revocadas hasta su expiracion natural.
type SessionRevoker interface {
	Revoke(ctx context.Context, tokenHash []byte, expiresAt time.Time) error
	IsRevoked(ctx context.Context, tokenHash []byte) (bool, error)
}

// Authorize decide si un rol puede ejecutar `method` sobre `path`.
//
// La politica es deliberadamente simple y explicita:
//   - lectura (GET/HEAD): cualquier rol autenticado, incluido el auditor;
//   - admin: todo, incluida la gestion de usuarios;
//   - metrologo: toda escritura salvo la gestion de usuarios;
//   - tecnico: solo escritura de captura y ejecucion (sesiones y runs);
//   - auditor: solo lectura.
func Authorize(role Role, method, path string) bool {
	if !role.Valid() {
		return false
	}
	readOnly := method == "GET" || method == "HEAD"
	if readOnly {
		return true
	}
	// Cambiar la PROPIA contrasena es de cualquier cuenta autenticada.
	if path == "/v1/auth/password" {
		return true
	}
	switch role {
	case RoleAdmin:
		return true
	case RoleMetrologo:
		return !strings.HasPrefix(path, "/v1/auth/users")
	case RoleTecnico:
		// El tecnico captura y ejecuta; la REVISION es un acto del metrologo
		// (segregacion de funciones: quien captura no aprueba su captura).
		if strings.HasSuffix(path, "/review") {
			return false
		}
		return strings.HasPrefix(path, "/v1/sessions") || strings.HasPrefix(path, "/v1/runs")
	case RoleAuditor:
		return false
	}
	return false
}
