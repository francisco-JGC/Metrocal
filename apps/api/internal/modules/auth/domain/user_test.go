package domain

import "testing"

// La politica de roles es la barrera principal: se verifica caso por caso.
func TestAuthorizePolicy(t *testing.T) {
	cases := []struct {
		role    Role
		method  string
		path    string
		allowed bool
	}{
		// Lectura: todos los roles, incluido el auditor.
		{RoleAuditor, "GET", "/v1/methods", true},
		{RoleTecnico, "GET", "/v1/versions/x", true},
		// Escritura de configuracion: solo admin y metrologo.
		{RoleMetrologo, "PUT", "/v1/versions/x/variables", true},
		{RoleAdmin, "PUT", "/v1/versions/x/variables", true},
		{RoleTecnico, "PUT", "/v1/versions/x/variables", false},
		{RoleAuditor, "POST", "/v1/versions", false},
		// Captura y ejecucion: tecnico incluido.
		{RoleTecnico, "POST", "/v1/sessions", true},
		{RoleTecnico, "POST", "/v1/runs/laboratory", true},
		{RoleAuditor, "POST", "/v1/runs/laboratory", false},
		// Gestion de usuarios: solo admin.
		{RoleMetrologo, "POST", "/v1/auth/users", false},
		{RoleAdmin, "POST", "/v1/auth/users", true},
		// Rol desconocido: nada.
		{Role("otro"), "GET", "/v1/methods", false},
	}
	for _, c := range cases {
		if got := Authorize(c.role, c.method, c.path); got != c.allowed {
			t.Errorf("Authorize(%s, %s %s) = %v, se esperaba %v",
				c.role, c.method, c.path, got, c.allowed)
		}
	}
}
