# syntax=docker/dockerfile:1
# web image (AD-24): build the PWA on Node, serve dist/ with Caddy (Caddyfile: /api proxy, local HTTPS, headers).

FROM node:24-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json .npmrc ./
COPY server/package.json server/
RUN npm ci --ignore-scripts
COPY . .
# public/_headers is for Cloudflare Pages only; Caddy sets the same headers itself.
RUN npm run build && rm -f dist/_headers

FROM caddy:2.11
COPY --from=build /repo/dist /srv
COPY Caddyfile /etc/caddy/Caddyfile
