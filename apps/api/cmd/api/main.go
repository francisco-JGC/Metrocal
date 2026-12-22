// Command api es el punto de entrada del backend empresarial de Metrocal.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/metrocal/platform/apps/api/internal/platform/config"
	"github.com/metrocal/platform/apps/api/internal/platform/engine"
	"github.com/metrocal/platform/apps/api/internal/platform/logging"
	"github.com/metrocal/platform/apps/api/internal/platform/postgres"
	"github.com/metrocal/platform/apps/api/internal/platform/server"
)

// version se inyecta en la compilacion: -ldflags "-X main.version=..."
var version = "0.1.0-dev"

func main() {
	// Sonda invocable desde Docker: la imagen final es `distroless` y no
	// incluye shell ni `curl`, asi que el binario sabe comprobarse a si mismo.
	if len(os.Args) > 1 && os.Args[1] == "--health-check" {
		if err := healthCheck(); err != nil {
			slog.Error("sonda de salud fallida", slog.String("error", err.Error()))
			os.Exit(1)
		}
		return
	}

	if err := run(); err != nil {
		slog.Error("el servicio termino con error", slog.String("error", err.Error()))
		os.Exit(1)
	}
}

// healthCheck consulta la sonda de vida local.
func healthCheck() error {
	port := os.Getenv("API_PORT")
	if port == "" {
		port = "8080"
	}

	client := &http.Client{Timeout: 3 * time.Second}
	resp, err := client.Get("http://127.0.0.1:" + port + "/healthz")
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusOK {
		return errors.New("la sonda de vida no devolvio 200")
	}
	return nil
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}

	logger := logging.New(cfg.LogLevel, string(cfg.Environment))
	slog.SetDefault(logger)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := postgres.Open(ctx, cfg.Database.URL, cfg.Database.MaxConns, cfg.Database.MinConns)
	if err != nil {
		return err
	}
	defer pool.Close()

	engineClient := engine.NewClient(cfg.Engine.BaseURL, cfg.Engine.Token, cfg.Engine.Timeout)

	handler := server.NewRouter(server.Dependencies{
		Config:  cfg,
		Logger:  logger,
		Pool:    pool,
		Engine:  engineClient,
		Version: version,
	})

	srv := &http.Server{
		Addr:              cfg.HTTP.Address(),
		Handler:           handler,
		ReadTimeout:       cfg.HTTP.ReadTimeout,
		ReadHeaderTimeout: 5 * time.Second,
		WriteTimeout:      cfg.HTTP.WriteTimeout,
		IdleTimeout:       120 * time.Second,
		MaxHeaderBytes:    1 << 20,
	}

	errs := make(chan error, 1)
	go func() {
		logger.Info("api escuchando",
			slog.String("address", cfg.HTTP.Address()),
			slog.String("environment", string(cfg.Environment)),
			slog.String("version", version),
		)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errs <- err
		}
	}()

	select {
	case err := <-errs:
		return err
	case <-ctx.Done():
		logger.Info("apagado ordenado iniciado")
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), cfg.HTTP.ShutdownTimeout)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		return err
	}
	logger.Info("api detenida de forma ordenada")
	return nil
}
