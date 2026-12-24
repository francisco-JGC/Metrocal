// Package server compone los modulos en un unico enrutador HTTP.
//
// Es el punto donde se inyectan explicitamente las dependencias de cada
// modulo. No contiene logica de negocio.
package server

import (
	"context"
	"log/slog"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5/pgxpool"

	auditloghttp "github.com/metrocal/platform/apps/api/internal/modules/auditlog/adapter/httpadapter"
	auditlogpg "github.com/metrocal/platform/apps/api/internal/modules/auditlog/adapter/postgresadapter"
	auditlogapp "github.com/metrocal/platform/apps/api/internal/modules/auditlog/app"
	authaudit "github.com/metrocal/platform/apps/api/internal/modules/auth/adapter/auditadapter"
	authhttp "github.com/metrocal/platform/apps/api/internal/modules/auth/adapter/httpadapter"
	authpg "github.com/metrocal/platform/apps/api/internal/modules/auth/adapter/postgresadapter"
	authapp "github.com/metrocal/platform/apps/api/internal/modules/auth/app"
	clientshttp "github.com/metrocal/platform/apps/api/internal/modules/clients/adapter/httpadapter"
	clientspg "github.com/metrocal/platform/apps/api/internal/modules/clients/adapter/postgresadapter"
	clientsapp "github.com/metrocal/platform/apps/api/internal/modules/clients/app"
	healthhttp "github.com/metrocal/platform/apps/api/internal/modules/health/adapter/httpadapter"
	healthapp "github.com/metrocal/platform/apps/api/internal/modules/health/app"
	methodsaudit "github.com/metrocal/platform/apps/api/internal/modules/methods/adapter/auditadapter"
	methodsengine "github.com/metrocal/platform/apps/api/internal/modules/methods/adapter/engineadapter"
	methodshttp "github.com/metrocal/platform/apps/api/internal/modules/methods/adapter/httpadapter"
	methodspdf "github.com/metrocal/platform/apps/api/internal/modules/methods/adapter/pdfadapter"
	methodspg "github.com/metrocal/platform/apps/api/internal/modules/methods/adapter/postgresadapter"
	methodsapp "github.com/metrocal/platform/apps/api/internal/modules/methods/app"
	methodsdomain "github.com/metrocal/platform/apps/api/internal/modules/methods/domain"
	patternshttp "github.com/metrocal/platform/apps/api/internal/modules/patterns/adapter/httpadapter"
	patternspg "github.com/metrocal/platform/apps/api/internal/modules/patterns/adapter/postgresadapter"
	patternsapp "github.com/metrocal/platform/apps/api/internal/modules/patterns/app"
	patternsdomain "github.com/metrocal/platform/apps/api/internal/modules/patterns/domain"
	"github.com/metrocal/platform/apps/api/internal/platform/audit"
	"github.com/metrocal/platform/apps/api/internal/platform/config"
	"github.com/metrocal/platform/apps/api/internal/platform/engine"
	"github.com/metrocal/platform/apps/api/internal/platform/httpx"
	"github.com/metrocal/platform/apps/api/internal/platform/pdf"
	"github.com/metrocal/platform/apps/api/internal/platform/postgres"
)

// Dependencies agrupa los recursos compartidos del proceso.
type Dependencies struct {
	Config  config.Config
	Logger  *slog.Logger
	Pool    *pgxpool.Pool
	Engine  *engine.Client
	Version string
}

// NewRouter compone el enrutador completo de la API publica.
func NewRouter(deps Dependencies) http.Handler {
	limiter := httpx.NewRateLimiter(deps.Config.HTTP.RateLimitRPS, deps.Config.HTTP.RateLimitBurst)

	r := chi.NewRouter()
	r.Use(middleware.Recoverer)
	r.Use(httpx.WithCorrelationID)
	r.Use(httpx.SecurityHeaders)
	r.Use(httpx.CORS(deps.Config.HTTP.AllowedOrigins))
	r.Use(httpx.RequestLogger(deps.Logger))
	r.Use(limiter.Middleware)

	healthService := healthapp.NewService(
		"metrocal-api",
		deps.Version,
		postgres.NewProbe(deps.Pool),
		engine.NewProbe(deps.Engine),
	)
	healthhttp.NewHandler(healthService).Routes(r)

	// Autenticacion y autorizacion por roles.
	authRepository := authpg.NewRepository(deps.Pool)
	accountRecorder := audit.NewRecorder(deps.Pool)
	authService := authapp.NewService(authRepository, authRepository, deps.Config.Session.SigningKey).
		WithAuditor(authaudit.NewAuditor(accountRecorder), authRepository)
	authHandler := authhttp.NewHandler(authService, deps.Config.Session.CookieSecure)
	authHandler.Routes(r)

	// Configuración y ejecución de métodos de calibración, protegidas por
	// sesion y rol: lectura para todos los roles, escritura segun politica.
	repository := methodspg.NewRepository(deps.Pool)
	auditRecorder := audit.NewRecorder(deps.Pool)
	patternsRepository := patternspg.NewRepository(deps.Pool)
	patternsService := patternsapp.NewService(
		patternsRepository, authaudit.NewAuditor(accountRecorder), patternsRepository,
	)
	methodsService := methodsapp.NewService(
		repository,
		repository,
		repository,
		methodsengine.NewAdapter(deps.Engine),
		methodsaudit.NewAuditor(auditRecorder),
		repository,
		methodspdf.NewRenderer(pdf.NewClient(deps.Config.PDF.BaseURL, deps.Config.PDF.Token)),
		patternCatalogAdapter{repository: patternsRepository, service: patternsService},
	)
	clientsRepository := clientspg.NewRepository(deps.Pool)
	clientsService := clientsapp.NewService(
		clientsRepository, authaudit.NewAuditor(accountRecorder), clientsRepository,
	)
	r.Group(func(r chi.Router) {
		r.Use(authHandler.Middleware)
		clientshttp.NewHandler(clientsService).Routes(r)
		patternshttp.NewHandler(patternsService).Routes(r)
		methodshttp.NewHandler(methodsService).Routes(r)
		// Bitacora de auditoria: lectura para cualquier rol autenticado.
		auditloghttp.NewHandler(auditlogapp.NewService(auditlogpg.NewReader(deps.Pool)), auditRecorder).Routes(r)
	})

	r.NotFound(func(w http.ResponseWriter, req *http.Request) {
		httpx.WriteProblem(w, req, http.StatusNotFound, "no_encontrado", "la ruta solicitada no existe")
	})
	r.MethodNotAllowed(func(w http.ResponseWriter, req *http.Request) {
		httpx.WriteProblem(w, req, http.StatusMethodNotAllowed, "metodo_no_permitido",
			"el metodo HTTP no esta permitido para esta ruta")
	})

	return r
}

// patternCatalogAdapter adapta el repositorio del catálogo de patrones al
// puerto que consume el módulo de métodos (próxima calibración por código).
// Vive en el ensamblador: los módulos no se importan entre sí.
type patternCatalogAdapter struct {
	repository *patternspg.Repository
	service    *patternsapp.Service
}

// CreateEntry da de alta la ficha de catálogo (la validación y la auditoría
// las hace el módulo de patrones).
func (a patternCatalogAdapter) CreateEntry(
	ctx context.Context, entry methodsdomain.CatalogEntry,
) error {
	_, err := a.service.Create(ctx, patternsdomain.Pattern{
		MethodCode:      entry.MethodCode,
		Equipment:       entry.Equipment,
		Code:            entry.Code,
		Brand:           entry.Brand,
		Traceability:    entry.Traceability,
		Certificate:     entry.Certificate,
		UsageType:       entry.UsageType,
		NextCalibration: entry.NextCalibration,
	})
	return err
}

func (a patternCatalogAdapter) NextCalibrations(
	ctx context.Context, methodCode string,
) (map[string]string, error) {
	patterns, err := a.repository.ListByMethod(ctx, methodCode)
	if err != nil {
		return nil, err
	}
	next := make(map[string]string, len(patterns))
	for _, pattern := range patterns {
		next[strings.TrimSpace(pattern.Code)] = pattern.NextCalibration
	}
	return next, nil
}
