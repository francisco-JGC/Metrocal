// Package app implementa los casos de uso de autenticacion: inicio de
// sesion con contrasena, emision y verificacion de fichas firmadas y el
// arranque de la primera cuenta administradora.
package app

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"

	"github.com/metrocal/platform/apps/api/internal/modules/auth/domain"
)

// TokenTTL es la vigencia de una sesion.
const TokenTTL = 12 * time.Hour

// Service orquesta los casos de uso de autenticacion.
type Service struct {
	repository domain.Repository
	revoker    domain.SessionRevoker
	signingKey []byte
	now        func() time.Time
}

// NewService construye el servicio con sus puertos y la clave de firma de
// sesiones (nunca se registra en logs).
func NewService(
	repository domain.Repository, revoker domain.SessionRevoker, signingKey string,
) *Service {
	return &Service{
		repository: repository,
		revoker:    revoker,
		signingKey: []byte(signingKey),
		now:        time.Now,
	}
}

// tokenHash identifica una ficha sin almacenarla: sha256 de la ficha entera.
func tokenHash(token string) []byte {
	digest := sha256.Sum256([]byte(token))
	return digest[:]
}

// Revoke invalida una ficha concreta hasta su expiracion natural: a partir
// de aqui, Identify la rechaza aunque la firma siga siendo valida.
func (s *Service) Revoke(ctx context.Context, token string) error {
	payload, err := s.verify(token)
	if err != nil {
		// Una ficha ya invalida no necesita revocacion.
		return nil
	}
	return s.revoker.Revoke(ctx, tokenHash(token), time.Unix(payload.ExpiresAt, 0))
}

// claims es la carga util de la ficha de sesion.
type claims struct {
	UserID    string `json:"uid"`
	Role      string `json:"rol"`
	ExpiresAt int64  `json:"exp"`
}

// Login verifica las credenciales y devuelve el usuario y su ficha firmada.
func (s *Service) Login(ctx context.Context, email, password string) (domain.User, string, error) {
	user, err := s.repository.GetByEmail(ctx, strings.ToLower(strings.TrimSpace(email)))
	if err != nil {
		// La causa concreta no se revela: credenciales invalidas, sin mas.
		return domain.User{}, "", domain.ErrInvalidCredentials
	}
	if bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(password)) != nil {
		return domain.User{}, "", domain.ErrInvalidCredentials
	}
	token, err := s.mint(user)
	if err != nil {
		return domain.User{}, "", err
	}
	return user, token, nil
}

// Identify resuelve la ficha de una peticion a su usuario activo.
//
// Una ficha revocada se rechaza aunque su firma y su expiracion sean
// validas; una cuenta desactivada tambien (GetByID filtra por activa).
func (s *Service) Identify(ctx context.Context, token string) (domain.User, error) {
	payload, err := s.verify(token)
	if err != nil {
		return domain.User{}, domain.ErrNotAuthenticated
	}
	revoked, err := s.revoker.IsRevoked(ctx, tokenHash(token))
	if err != nil || revoked {
		return domain.User{}, domain.ErrNotAuthenticated
	}
	user, err := s.repository.GetByID(ctx, payload.UserID)
	if err != nil {
		return domain.User{}, domain.ErrNotAuthenticated
	}
	return user, nil
}

// Bootstrap crea la primera cuenta administradora si no existe ninguna.
//
// Es la unica via de alta inicial: no hay credenciales en el repositorio ni
// en las migraciones. Con usuarios ya creados devuelve ErrAlreadyBootstrapped.
func (s *Service) Bootstrap(ctx context.Context, email, password, displayName string) (domain.User, error) {
	count, err := s.repository.Count(ctx)
	if err != nil {
		return domain.User{}, err
	}
	if count > 0 {
		return domain.User{}, domain.ErrAlreadyBootstrapped
	}
	return s.CreateUser(ctx, email, password, displayName, domain.RoleAdmin)
}

// CreateUser da de alta una cuenta con su rol.
func (s *Service) CreateUser(
	ctx context.Context, email, password, displayName string, role domain.Role,
) (domain.User, error) {
	if !role.Valid() {
		return domain.User{}, fmt.Errorf("rol desconocido: %q", role)
	}
	if len(password) < 10 {
		return domain.User{}, errors.New("la contrasena debe tener al menos 10 caracteres")
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return domain.User{}, fmt.Errorf("no fue posible proteger la contrasena: %w", err)
	}
	return s.repository.Create(ctx, domain.User{
		Email:        strings.ToLower(strings.TrimSpace(email)),
		DisplayName:  displayName,
		PasswordHash: string(hash),
		Role:         role,
	})
}

// ListUsers enumera las cuentas (solo para administracion).
func (s *Service) ListUsers(ctx context.Context) ([]domain.User, error) {
	return s.repository.List(ctx)
}

// mint firma una ficha HMAC-SHA256 con usuario, rol y expiracion.
func (s *Service) mint(user domain.User) (string, error) {
	payload, err := json.Marshal(claims{
		UserID:    user.ID,
		Role:      string(user.Role),
		ExpiresAt: s.now().Add(TokenTTL).Unix(),
	})
	if err != nil {
		return "", fmt.Errorf("no fue posible emitir la sesion: %w", err)
	}
	body := base64.RawURLEncoding.EncodeToString(payload)
	return body + "." + s.sign(body), nil
}

func (s *Service) verify(token string) (claims, error) {
	body, signature, found := strings.Cut(token, ".")
	if !found || !hmac.Equal([]byte(signature), []byte(s.sign(body))) {
		return claims{}, domain.ErrNotAuthenticated
	}
	raw, err := base64.RawURLEncoding.DecodeString(body)
	if err != nil {
		return claims{}, domain.ErrNotAuthenticated
	}
	var payload claims
	if err := json.Unmarshal(raw, &payload); err != nil {
		return claims{}, domain.ErrNotAuthenticated
	}
	if s.now().Unix() >= payload.ExpiresAt {
		return claims{}, domain.ErrNotAuthenticated
	}
	return payload, nil
}

func (s *Service) sign(body string) string {
	mac := hmac.New(sha256.New, s.signingKey)
	mac.Write([]byte(body))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}
