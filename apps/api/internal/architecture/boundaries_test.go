// Package architecture verifica automaticamente los limites de la
// arquitectura hexagonal.
//
// Estas pruebas fallan si un paquete cruza una frontera: por ejemplo, si el
// dominio pasa a depender de HTTP o de PostgreSQL. Son el mecanismo que impide
// que la arquitectura se erosione con el tiempo.
package architecture_test

import (
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// prohibidosEnDominio lista las dependencias que el nucleo no puede importar.
var prohibidosEnDominio = []string{
	"net/http",
	"github.com/go-chi/chi",
	"github.com/jackc/pgx",
	"database/sql",
	"encoding/json",
}

// prohibidosEnAplicacion: la capa de casos de uso tampoco conoce el transporte
// ni el motor de persistencia concreto; se comunica por puertos.
var prohibidosEnAplicacion = []string{
	"net/http",
	"github.com/go-chi/chi",
	"github.com/jackc/pgx",
	"database/sql",
}

func TestElDominioNoDependeDeInfraestructura(t *testing.T) {
	verificarCapa(t, "domain", prohibidosEnDominio)
}

func TestLaCapaDeAplicacionNoDependeDeInfraestructura(t *testing.T) {
	verificarCapa(t, "app", prohibidosEnAplicacion)
}

func TestLosModulosNoSeImportanEntreSi(t *testing.T) {
	root := moduleRoot(t)
	modulesDir := filepath.Join(root, "internal", "modules")

	entries, err := os.ReadDir(modulesDir)
	if err != nil {
		t.Fatalf("no fue posible leer los modulos: %v", err)
	}

	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		moduleName := entry.Name()
		walkGoFiles(t, filepath.Join(modulesDir, moduleName), func(path string, imports []string) {
			for _, imported := range imports {
				if !strings.Contains(imported, "/internal/modules/") {
					continue
				}
				if strings.Contains(imported, "/internal/modules/"+moduleName+"/") {
					continue
				}
				t.Errorf("%s importa otro modulo directamente (%s); use un puerto explicito",
					relativo(root, path), imported)
			}
		})
	}
}

func TestLaPlataformaNoDependeDeLosModulosDeNegocio(t *testing.T) {
	root := moduleRoot(t)
	// `platform/server` es la unica excepcion: es el ensamblador que inyecta
	// las dependencias de cada modulo.
	walkGoFiles(t, filepath.Join(root, "internal", "platform"), func(path string, imports []string) {
		if strings.Contains(filepath.ToSlash(path), "/platform/server/") {
			return
		}
		for _, imported := range imports {
			// Los adaptadores pueden implementar puertos del dominio, pero no
			// depender de casos de uso ni de adaptadores de otros modulos.
			if strings.Contains(imported, "/internal/modules/") && !strings.HasSuffix(imported, "/domain") {
				t.Errorf("%s depende de la capa de aplicacion o de un adaptador de negocio (%s)",
					relativo(root, path), imported)
			}
		}
	})
}

func verificarCapa(t *testing.T, capa string, prohibidos []string) {
	t.Helper()
	root := moduleRoot(t)
	modulesDir := filepath.Join(root, "internal", "modules")

	entries, err := os.ReadDir(modulesDir)
	if err != nil {
		t.Fatalf("no fue posible leer los modulos: %v", err)
	}

	revisados := 0
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		layerDir := filepath.Join(modulesDir, entry.Name(), capa)
		if _, err := os.Stat(layerDir); err != nil {
			continue
		}
		revisados++
		walkGoFiles(t, layerDir, func(path string, imports []string) {
			for _, imported := range imports {
				for _, prohibido := range prohibidos {
					if imported == prohibido || strings.HasPrefix(imported, prohibido+"/") {
						t.Errorf("%s importa %q, prohibido en la capa %q",
							relativo(root, path), imported, capa)
					}
				}
			}
		})
	}

	if revisados == 0 {
		t.Fatalf("no se encontro ninguna capa %q que verificar", capa)
	}
}

func walkGoFiles(t *testing.T, dir string, fn func(path string, imports []string)) {
	t.Helper()
	fileSet := token.NewFileSet()

	err := filepath.WalkDir(dir, func(path string, entry os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		file, err := parser.ParseFile(fileSet, path, nil, parser.ImportsOnly)
		if err != nil {
			t.Errorf("no fue posible analizar %s: %v", path, err)
			return nil
		}
		imports := make([]string, 0, len(file.Imports))
		for _, spec := range file.Imports {
			imports = append(imports, strings.Trim(spec.Path.Value, `"`))
		}
		fn(path, imports)
		return nil
	})
	if err != nil {
		t.Fatalf("no fue posible recorrer %s: %v", dir, err)
	}
}

func moduleRoot(t *testing.T) string {
	t.Helper()
	dir, err := os.Getwd()
	if err != nil {
		t.Fatalf("no fue posible obtener el directorio actual: %v", err)
	}
	for range 10 {
		if _, err := os.Stat(filepath.Join(dir, "go.mod")); err == nil {
			return dir
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			break
		}
		dir = parent
	}
	t.Fatal("no se encontro go.mod")
	return ""
}

func relativo(root, path string) string {
	rel, err := filepath.Rel(root, path)
	if err != nil {
		return path
	}
	return filepath.ToSlash(rel)
}
