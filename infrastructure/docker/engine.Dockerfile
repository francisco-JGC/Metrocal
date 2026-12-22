# syntax=docker/dockerfile:1.7
# Imagen del motor de calculo (Rust).
# El motor NO se publica en Internet: solo escucha en la red interna.

FROM rust:1.98-slim-bookworm AS build
WORKDIR /src

# Capa de dependencias: se compilan con fuentes vacias para cachearlas.
COPY engine/Cargo.toml engine/Cargo.lock ./
COPY engine/crates/calculation-core/Cargo.toml crates/calculation-core/
COPY engine/crates/calculation-dsl/Cargo.toml crates/calculation-dsl/
COPY engine/crates/calculation-functions/Cargo.toml crates/calculation-functions/
COPY engine/crates/calculation-units/Cargo.toml crates/calculation-units/
COPY engine/crates/calculation-trace/Cargo.toml crates/calculation-trace/
COPY engine/crates/calculation-service/Cargo.toml crates/calculation-service/
RUN set -eux; \
    for crate in calculation-core calculation-dsl calculation-functions calculation-units calculation-trace; do \
      mkdir -p "crates/$crate/src"; echo "" > "crates/$crate/src/lib.rs"; \
    done; \
    mkdir -p crates/calculation-service/src; \
    echo "fn main() {}" > crates/calculation-service/src/main.rs; \
    echo "" > crates/calculation-service/src/lib.rs
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/src/target \
    cargo build --release --bin calculation-service || true

# Codigo real.
COPY engine/ ./
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/src/target \
    touch crates/*/src/lib.rs crates/calculation-service/src/main.rs && \
    cargo build --release --bin calculation-service && \
    cp target/release/calculation-service /usr/local/bin/calculation-service

FROM debian:bookworm-slim AS runtime
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 --no-create-home motor
COPY --from=build /usr/local/bin/calculation-service /usr/local/bin/calculation-service
USER motor
EXPOSE 9090
ENTRYPOINT ["/usr/local/bin/calculation-service"]
