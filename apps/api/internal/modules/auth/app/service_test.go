package app

import (
	"context"
	"testing"
	"time"

	"github.com/metrocal/platform/apps/api/internal/modules/auth/domain"
)

// memoryRepository es un doble de pruebas en memoria.
type memoryRepository struct {
	users []domain.User
}

func (m *memoryRepository) GetByEmail(_ context.Context, email string) (domain.User, error) {
	for _, u := range m.users {
		if u.Email == email {
			return u, nil
		}
	}
	return domain.User{}, domain.ErrInvalidCredentials
}

func (m *memoryRepository) GetByID(_ context.Context, id string) (domain.User, error) {
	for _, u := range m.users {
		if u.ID == id {
			return u, nil
		}
	}
	return domain.User{}, domain.ErrNotAuthenticated
}

func (m *memoryRepository) Count(_ context.Context) (int64, error) {
	return int64(len(m.users)), nil
}

func (m *memoryRepository) Create(_ context.Context, user domain.User) (domain.User, error) {
	user.ID = "u-1"
	user.Active = true
	m.users = append(m.users, user)
	return user, nil
}

func (m *memoryRepository) List(_ context.Context) ([]domain.User, error) {
	return m.users, nil
}

func TestLoginAndIdentifyRoundTrip(t *testing.T) {
	repo := &memoryRepository{}
	service := NewService(repo, "clave-de-firma-de-pruebas")
	ctx := context.Background()

	created, err := service.Bootstrap(ctx, "Admin@Metrocal.local", "contrasena-larga", "Admin")
	if err != nil {
		t.Fatalf("bootstrap: %v", err)
	}
	if created.Role != domain.RoleAdmin {
		t.Fatalf("la primera cuenta debe ser admin, es %s", created.Role)
	}
	// El correo queda normalizado.
	if created.Email != "admin@metrocal.local" {
		t.Fatalf("correo sin normalizar: %s", created.Email)
	}

	// Un segundo arranque se rechaza.
	if _, err := service.Bootstrap(ctx, "otro@x.io", "contrasena-larga", ""); err == nil {
		t.Fatal("el segundo bootstrap debe fallar")
	}

	user, token, err := service.Login(ctx, "admin@metrocal.local", "contrasena-larga")
	if err != nil {
		t.Fatalf("login: %v", err)
	}
	identified, err := service.Identify(ctx, token)
	if err != nil {
		t.Fatalf("identify: %v", err)
	}
	if identified.ID != user.ID {
		t.Fatal("la ficha no identifica al mismo usuario")
	}

	// Contrasena incorrecta: siempre el mismo error.
	if _, _, err := service.Login(ctx, "admin@metrocal.local", "incorrecta"); err == nil {
		t.Fatal("el login con contrasena incorrecta debe fallar")
	}

	// Ficha manipulada: rechazada.
	if _, err := service.Identify(ctx, token+"x"); err == nil {
		t.Fatal("una ficha manipulada debe rechazarse")
	}

	// Ficha expirada: rechazada.
	service.now = func() time.Time { return time.Now().Add(TokenTTL + time.Hour) }
	if _, err := service.Identify(ctx, token); err == nil {
		t.Fatal("una ficha expirada debe rechazarse")
	}
}
