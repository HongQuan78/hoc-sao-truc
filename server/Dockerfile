# syntax=docker/dockerfile:1
# api image (AD-24). Build from the repo root: docker build -f server/Dockerfile .
# The runtime stage holds only the esbuild bundle and the migrations: no node_modules, no secrets.

FROM node:24-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json .npmrc ./
COPY server/package.json server/
# Root and server deps: esbuild bundles src/core, which may import root packages.
RUN npm ci --ignore-scripts
COPY src/core src/core
COPY server server
RUN npm -w server run build

FROM node:24-alpine
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    SEED_DEV_DATA=false
WORKDIR /app
COPY --from=build /repo/server/dist ./dist
COPY --from=build /repo/server/drizzle ./drizzle
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/main.js"]
