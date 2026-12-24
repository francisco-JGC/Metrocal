# Metrocal — tareas de desarrollo.
#
# Requisitos mínimos: Docker + Docker Compose. Las tareas marcadas como
# "nativas" requieren además Node 22+, Go 1.25+, Rust 1.98+ y uv.
#
# Ejecute `make help` para ver el catálogo completo.

SHELL := /bin/bash
.DEFAULT_GOAL := help
.ONESHELL:

COMPOSE := docker compose
GO_IMAGE := golang:1.25-alpine
UV_IMAGE := ghcr.io/astral-sh/uv:python3.12-bookworm-slim
ROOT := $(shell pwd)

# Las tareas de Go y Python pueden ejecutarse en contenedor (CONTAINER=1, por
# omisión) o con las herramientas instaladas en el equipo (CONTAINER=0).
CONTAINER ?= 1
ifeq ($(CONTAINER),1)
GO_RUN := docker run --rm -v "$(ROOT)/apps/api":/app -v metrocal-gomod:/go/pkg/mod -w /app $(GO_IMAGE) sh -c
PY_RUN := docker run --rm -v "$(ROOT)/tools/reverse-engineering":/w -w /w $(UV_IMAGE) sh -c
else
GO_RUN := cd apps/api &&
PY_RUN := cd tools/reverse-engineering &&
endif

.PHONY: help
help: ## Muestra este catálogo
	@grep -hE '^[a-zA-Z0-9_.-]+:.*?## ' $(MAKEFILE_LIST) \
	 | sort \
	 | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-22s\033[0m %s\n", $$1, $$2}'

# ---------------------------------------------------------------------------
# Entorno
# ---------------------------------------------------------------------------

.PHONY: env
env: ## Crea .env a partir de .env.example con secretos aleatorios
	@if [ -f .env ]; then echo ".env ya existe; no se sobrescribe."; exit 0; fi
	@PG_PASS=$$(openssl rand -hex 16); \
	 ENGINE_TOK=$$(openssl rand -base64 48 | tr -d '\n/+=' | head -c 48); \
	 SESSION_KEY=$$(openssl rand -base64 48 | tr -d '\n/+=' | head -c 48); \
	 S3_SECRET=$$(openssl rand -hex 16); \
	 sed -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$$PG_PASS|" \
	     -e "s|^DATABASE_URL=.*|DATABASE_URL=postgres://metrocal:$$PG_PASS@postgres:5432/metrocal?sslmode=disable|" \
	     -e "s|^ENGINE_INTERNAL_TOKEN=.*|ENGINE_INTERNAL_TOKEN=$$ENGINE_TOK|" \
	     -e "s|^SESSION_SIGNING_KEY=.*|SESSION_SIGNING_KEY=$$SESSION_KEY|" \
	     -e "s|^S3_SECRET_ACCESS_KEY=.*|S3_SECRET_ACCESS_KEY=$$S3_SECRET|" \
	     -e "s|^VITE_API_BASE_URL=.*|VITE_API_BASE_URL=http://localhost:8080/api|" \
	     .env.example > .env
	@chmod 600 .env
	@echo ".env creado con secretos aleatorios (no se versiona)."

.PHONY: install
install: ## Instala las dependencias de Node del monorepositorio
	npm install

# ---------------------------------------------------------------------------
# Entorno local con Docker
# ---------------------------------------------------------------------------

.PHONY: up
up: ## Levanta el entorno completo
	$(COMPOSE) up -d --build
	@echo "Gateway:        http://localhost:8080"
	@echo "Almacenamiento: http://localhost:9000 (doble de desarrollo)"

.PHONY: down
down: ## Detiene el entorno conservando los datos
	$(COMPOSE) down

.PHONY: clean
clean: ## Detiene el entorno y BORRA los volúmenes de datos
	$(COMPOSE) down -v

.PHONY: logs
logs: ## Sigue los registros de todos los servicios
	$(COMPOSE) logs -f --tail=100

.PHONY: ps
ps: ## Estado de los servicios
	$(COMPOSE) ps

.PHONY: smoke
smoke: ## Comprueba la cadena navegador -> API -> PostgreSQL y motor
	@bash scripts/smoke-test.sh

# ---------------------------------------------------------------------------
# Base de datos
# ---------------------------------------------------------------------------

.PHONY: migrate
migrate: ## Aplica las migraciones pendientes
	$(COMPOSE) run --rm migrate up

.PHONY: migrate-down
migrate-down: ## Revierte la última migración
	$(COMPOSE) run --rm migrate down

.PHONY: migrate-status
migrate-status: ## Muestra el estado de las migraciones
	$(COMPOSE) run --rm migrate status

.PHONY: sqlc
sqlc: ## Regenera el acceso tipado a PostgreSQL
	docker run --rm -v "$(ROOT)/apps/api":/src -w /src sqlc/sqlc:1.30.0 generate

.PHONY: psql
psql: ## Abre una sesión psql contra la base local
	$(COMPOSE) exec postgres psql -U $${POSTGRES_USER:-metrocal} -d $${POSTGRES_DB:-metrocal}

# ---------------------------------------------------------------------------
# Frontend
# ---------------------------------------------------------------------------

.PHONY: web-dev
web-dev: ## Servidor de desarrollo del frontend (puerto 5173)
	npm run web:dev

.PHONY: web-build
web-build: ## Compila el frontend
	npm run web:build

.PHONY: web-test
web-test: ## Pruebas del frontend
	npm run web:test

.PHONY: web-lint
web-lint: ## Linting del frontend
	npm run web:lint

# ---------------------------------------------------------------------------
# Motor de cálculo
# ---------------------------------------------------------------------------

.PHONY: engine-build
engine-build: ## Compila el motor
	cd engine && cargo build

.PHONY: engine-test
engine-test: ## Pruebas del motor
	cd engine && cargo test --workspace

.PHONY: engine-lint
engine-lint: ## Clippy y formato del motor
	cd engine && cargo clippy --all-targets -- -D warnings && cargo fmt --all --check

.PHONY: engine-bench
engine-bench: ## Benchmarks reproducibles del núcleo
	cd engine && cargo bench -p calculation-core

# ---------------------------------------------------------------------------
# Backend
# ---------------------------------------------------------------------------

.PHONY: api-build
api-build: ## Compila el backend
	$(GO_RUN) "go build ./..."

.PHONY: api-test
api-test: ## Pruebas del backend con detector de carreras
	$(GO_RUN) "apk add --no-cache gcc musl-dev >/dev/null 2>&1 || true; go test -race ./..."

.PHONY: api-lint
api-lint: ## Vet y formato del backend
	$(GO_RUN) "go vet ./... && test -z \"\$$(gofmt -l .)\""

# ---------------------------------------------------------------------------
# Ingeniería inversa (Python)
# ---------------------------------------------------------------------------

.PHONY: seeds-extract
seeds-extract: ## Extrae semillas de los libros llenados en references/seeds/excels
	docker run --rm -v "$(ROOT)":/r -w /r/tools/reverse-engineering $(UV_IMAGE) sh -c \
	  "uv run python -m metrocal_re.pipeline.extract_case /r/references/seeds/excels/*.xlsx --out /r/references/seeds"

.PHONY: seeds-check
seeds-check: ## Regresión por semillas contra la versión piloto (SEED_VERSION para otra)
	python3 scripts/seed-regression.py --version $(or $(SEED_VERSION),fase2c-v1)

.PHONY: re-test
re-test: ## Pruebas de las herramientas de ingeniería inversa
	$(PY_RUN) "uv run pytest"

.PHONY: re-lint
re-lint: ## Linting y tipado de las herramientas de ingeniería inversa
	$(PY_RUN) "uv run ruff check . && uv run ruff format --check . && uv run mypy"

# ---------------------------------------------------------------------------
# Contratos y calidad transversal
# ---------------------------------------------------------------------------

.PHONY: contracts
contracts: ## Valida los JSON Schema, los ejemplos y los documentos OpenAPI
	npm run contracts:validate

.PHONY: naming
naming: ## Comprueba la convención de idioma: código en inglés, comentarios en español
	python3 scripts/check_naming.py

.PHONY: format
format: ## Aplica formato a todo el repositorio
	npm run format
	cd engine && cargo fmt --all
	$(GO_RUN) "gofmt -w ."
	$(PY_RUN) "uv run ruff format ."

.PHONY: lint
lint: naming web-lint engine-lint api-lint re-lint contracts ## Linting de todo el repositorio

.PHONY: test
test: web-test engine-test api-test re-test ## Pruebas de todo el repositorio

.PHONY: check
check: lint test ## Validación completa previa a un commit
	@echo "Validación completa superada."
