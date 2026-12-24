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

func (m *memoryRepository) GetByIDAny(_ context.Context, id string) (domain.User, error) {
	for _, u := range m.users {
		if u.ID == id {
			return u, nil
		}
	}
	return domain.User{}, domain.ErrNotAuthenticated
}

func (m *memoryRepository) SetStatus(_ context.Context, id string, active bool) (domain.User, error) {
	for i := range m.users {
		if m.users[i].ID == id {
			m.users[i].Active = active
			return m.users[i], nil
		}
	}
	return domain.User{}, domain.ErrNotAuthenticated
}

func (m *memoryRepository) SetRole(_ context.Context, id string, role domain.Role) (domain.User, error) {
	for i := range m.users {
		if m.users[i].ID == id {
			m.users[i].Role = role
			return m.users[i], nil
		}
	}
	return domain.User{}, domain.ErrNotAuthenticated
}

func (m *memoryRepository) SetPassword(_ context.Context, id, hash string) (domain.User, error) {
	for i := range m.users {
		if m.users[i].ID == id {
			m.users[i].PasswordHash = hash
			m.users[i].PasswordChangedAt = time.Now()
			return m.users[i], nil
		}
	}
	return domain.User{}, domain.ErrNotAuthenticated
}

func (m *memoryRepository) CountActiveAdmins(_ context.Context) (int64, error) {
	var count int64
	for _, u := range m.users {
		if u.Role == domain.RoleAdmin && u.Active {
			count++
		}
	}
	return count, nil
}

// Fakes de bitácora y transacción para los casos de gestión de cuentas.
type memoryAuditor struct{ actions []string }

func (m *memoryAuditor) Record(
	_ context.Context, action, _, _ string, _ map[string]any,
) error {
	m.actions = append(m.actions, action)
	return nil
}

type directTx struct{}

func (directTx) InTransaction(ctx context.Context, fn func(ctx context.Context) error) error {
	return fn(ctx)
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

// memoryRevoker es un doble en memoria del puerto de revocacion.
type memoryRevoker struct {
	revoked map[string]time.Time
}

func (m *memoryRevoker) Revoke(_ context.Context, hash []byte, expiresAt time.Time) error {
	if m.revoked == nil {
		m.revoked = map[string]time.Time{}
	}
	m.revoked[string(hash)] = expiresAt
	return nil
}

func (m *memoryRevoker) IsRevoked(_ context.Context, hash []byte) (bool, error) {
	expiry, found := m.revoked[string(hash)]
	return found && time.Now().Before(expiry), nil
}

func TestLoginAndIdentifyRoundTrip(t *testing.T) {
	repo := &memoryRepository{}
	service := NewService(repo, &memoryRevoker{}, "clave-de-firma-de-pruebas").WithAuditor(&memoryAuditor{}, directTx{})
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

// La revocacion invalida la ficha aunque su firma y expiracion sean validas.
func TestRevokedTokenIsRejected(t *testing.T) {
	repo := &memoryRepository{}
	service := NewService(repo, &memoryRevoker{}, "clave-de-firma-de-pruebas").WithAuditor(&memoryAuditor{}, directTx{})
	ctx := context.Background()
	if _, err := service.Bootstrap(ctx, "a@x.io", "contrasena-larga", ""); err != nil {
		t.Fatalf("bootstrap: %v", err)
	}
	_, token, err := service.Login(ctx, "a@x.io", "contrasena-larga")
	if err != nil {
		t.Fatalf("login: %v", err)
	}
	if _, err := service.Identify(ctx, token); err != nil {
		t.Fatalf("la ficha recien emitida debe ser valida: %v", err)
	}
	if err := service.Revoke(ctx, token); err != nil {
		t.Fatalf("revocar: %v", err)
	}
	if _, err := service.Identify(ctx, token); err == nil {
		t.Fatal("una ficha revocada debe rechazarse")
	}
	// Revocar una ficha ya invalida no es un error.
	if err := service.Revoke(ctx, token+"x"); err != nil {
		t.Fatalf("revocar una ficha invalida no debe fallar: %v", err)
	}
}

// Las salvaguardas de la gestión de cuentas: nadie se bloquea a sí mismo y
// siempre queda un administrador activo; todo queda auditado.
func TestUserManagementSafeguards(t *testing.T) {
	repo := &memoryRepository{users: []domain.User{
		{ID: "a-1", Email: "admin@x", Role: domain.RoleAdmin, Active: true},
		{ID: "t-1", Email: "tec@x", Role: domain.RoleTecnico, Active: true},
	}}
	auditor := &memoryAuditor{}
	service := NewService(repo, &memoryRevoker{}, "clave").WithAuditor(auditor, directTx{})

	if _, err := service.SetUserStatus(context.Background(), "a-1", "a-1", false); err == nil {
		t.Fatal("no debe poder desactivarse a sí mismo")
	}
	if _, err := service.SetUserStatus(context.Background(), "t-1", "a-1", false); err == nil {
		t.Fatal("no debe quedar la plataforma sin administradores activos")
	}
	if _, err := service.SetUserRole(context.Background(), "t-1", "a-1", domain.RoleTecnico); err == nil {
		t.Fatal("el último administrador no puede dejar de serlo")
	}
	if _, err := service.SetUserRole(context.Background(), "a-1", "a-1", domain.RoleTecnico); err == nil {
		t.Fatal("nadie cambia su propio rol")
	}
	user, err := service.SetUserStatus(context.Background(), "a-1", "t-1", false)
	if err != nil || user.Active {
		t.Fatalf("desactivar al técnico debía funcionar: %v", err)
	}
	if len(auditor.actions) == 0 || auditor.actions[len(auditor.actions)-1] != "user.set_status" {
		t.Fatalf("la acción debe quedar auditada: %v", auditor.actions)
	}
}

// Una ficha emitida antes del cambio de contraseña deja de valer.
func TestPasswordChangeInvalidatesTokens(t *testing.T) {
	repo := &memoryRepository{}
	auditor := &memoryAuditor{}
	service := NewService(repo, &memoryRevoker{}, "clave").WithAuditor(auditor, directTx{})
	user, err := service.Bootstrap(context.Background(), "admin@x", "contrasena-larga", "Admin")
	if err != nil {
		t.Fatalf("bootstrap: %v", err)
	}
	_, token, err := service.Login(context.Background(), "admin@x", "contrasena-larga")
	if err != nil {
		t.Fatalf("login: %v", err)
	}
	if _, err := service.Identify(context.Background(), token); err != nil {
		t.Fatalf("la ficha recién emitida debe valer: %v", err)
	}
	// El cambio de contraseña sella password_changed_at en el futuro de iat.
	time.Sleep(1100 * time.Millisecond)
	if _, err := service.ChangeMyPassword(
		context.Background(), user.ID, "contrasena-larga", "otra-contrasena-larga",
	); err != nil {
		t.Fatalf("cambio de contraseña: %v", err)
	}
	if _, err := service.Identify(context.Background(), token); err == nil {
		t.Fatal("la ficha anterior al cambio de contraseña no debe valer")
	}
}
