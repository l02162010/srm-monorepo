FROM node:24-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
COPY contracts contracts
COPY packages packages
COPY apps/procurement-web apps/procurement-web
RUN pnpm install --offline --frozen-lockfile --filter @srm/procurement-web...
RUN pnpm --filter @srm/procurement-web build

FROM caddy:2-alpine
COPY apps/procurement-web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/procurement-web/dist /srv
ARG APP_VERSION=dev GIT_SHA=local BUILT_AT=
RUN printf '{"version":"%s","commit":"%s","builtAt":"%s"}' "$APP_VERSION" "$GIT_SHA" "$BUILT_AT" > /srv/version.json
EXPOSE 8080
HEALTHCHECK --interval=5s --timeout=3s --start-period=10s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
