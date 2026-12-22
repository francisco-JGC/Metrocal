# syntax=docker/dockerfile:1.7
# Imagen del backend empresarial (Go).
# Contexto de construccion esperado: la raiz del monorepositorio.

FROM golang:1.25-alpine AS build
WORKDIR /src

# Las dependencias se resuelven en una capa propia para aprovechar la cache.
COPY apps/api/go.mod apps/api/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download

COPY apps/api/ ./

ARG VERSION=0.1.0-dev
# CGO desactivado: binario estatico, imagen final sin sistema operativo.
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=linux go build \
      -trimpath \
      -ldflags "-s -w -X main.version=${VERSION}" \
      -o /out/api ./cmd/api

FROM gcr.io/distroless/static-debian12:nonroot AS runtime
WORKDIR /
COPY --from=build /out/api /usr/local/bin/api
USER nonroot:nonroot
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/api"]
