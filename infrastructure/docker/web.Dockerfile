# syntax=docker/dockerfile:1.7
# Imagen del frontend: compilacion con Node y publicacion estatica con Nginx.

FROM node:26-alpine AS build
WORKDIR /src

COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
COPY tests/e2e/package.json tests/e2e/
RUN npm ci --workspace=@metrocal/web --include-workspace-root

COPY packages/contracts/ packages/contracts/
COPY apps/web/ apps/web/

ARG VITE_API_BASE_URL=http://localhost:8080
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN npm run build --workspace=@metrocal/web

FROM nginx:1.27-alpine AS runtime
COPY infrastructure/nginx/web.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/apps/web/dist /usr/share/nginx/html
EXPOSE 8081
