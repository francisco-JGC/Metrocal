# syntax=docker/dockerfile:1.7
# Ejecutor de migraciones con Goose. Es un contenedor de un solo uso.

FROM golang:1.25-alpine AS build
ARG GOOSE_VERSION=v3.26.0
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go install github.com/pressly/goose/v3/cmd/goose@${GOOSE_VERSION}

FROM alpine:3.21 AS runtime
RUN apk add --no-cache ca-certificates
COPY --from=build /go/bin/goose /usr/local/bin/goose
WORKDIR /migrations
ENTRYPOINT ["goose"]
CMD ["up"]
